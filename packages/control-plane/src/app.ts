import { createReadStream, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import {
  authenticateRunner,
  canLeaveVerify,
  claimNextRun,
  createInstallationAccessToken,
  finishRun,
  getActivePipeline,
  getCiChecksForHead,
  getPullRequest,
  ingestIssueSnapshot,
  listRunEvents,
  listRuns,
  listWorkItems,
  loadPipelineFromFile,
  publishGateCheck,
  publishGateIfReviewEntered,
  readGitHubAppConfigFromEnv,
  recordCiStatus,
  refreshCiCacheFromChecks,
  registerRunner,
  submitVerdict,
  syncCiForWorkItem,
  touchRunner,
  tryAutoReviewerVerdict,
  upsertPullRequest,
} from "@mydevtodos/core";
import type { HealthStatus } from "@mydevtodos/protocol";
import { pingStorage, type Storage } from "@mydevtodos/storage";
import Fastify, { type FastifyInstance } from "fastify";
import { registerGitHubAppCallback } from "./github-app-callback.js";
import { fetchOpenIssues } from "./github-sync.js";

export const VERSION = "0.0.0";

export type AppOptions = {
  storage: Storage;
  staticRoot: string;
  pipelinePath?: string;
};

function bearerToken(authorization: string | undefined): string | null {
  if (!authorization?.startsWith("Bearer ")) return null;
  return authorization.slice("Bearer ".length).trim() || null;
}

export function buildApp(options: AppOptions): FastifyInstance {
  const { storage, staticRoot, pipelinePath } = options;
  const app = Fastify({ logger: true });

  if (pipelinePath && existsSync(pipelinePath)) {
    loadPipelineFromFile(storage, pipelinePath);
  }

  registerGitHubAppCallback(app);

  app.get("/health", async (): Promise<HealthStatus> => {
    const checks: Record<string, "ok" | "fail"> = { database: "ok", pipeline: "ok" };
    try {
      pingStorage(storage);
    } catch {
      checks.database = "fail";
      return { status: "degraded", service: "control-plane", version: VERSION, checks };
    }
    if (!getActivePipeline(storage)) {
      checks.pipeline = "fail";
      return { status: "degraded", service: "control-plane", version: VERSION, checks };
    }
    return { status: "ok", service: "control-plane", version: VERSION, checks };
  });

  app.get("/api/v1/work-items", async () => {
    const items = listWorkItems(storage).map((item) => {
      const stage = item.stageKey?.toLowerCase();
      if (stage !== "verify" && stage !== "review") return item;
      const gate = canLeaveVerify(storage, item.id);
      const pullRequest = getPullRequest(storage, item.id);
      const ciChecks =
        pullRequest?.headSha != null
          ? getCiChecksForHead(storage, item.id, pullRequest.headSha)
          : [];
      return { ...item, gate, pullRequest, ciChecks };
    });
    return { items };
  });
  app.get("/api/v1/runs", async () => ({ runs: listRuns(storage) }));
  app.get<{ Params: { runId: string } }>("/api/v1/runs/:runId/events", async (request) => ({
    events: listRunEvents(storage, request.params.runId),
  }));

  app.post("/api/v1/integrations/github/sync", async (_request, reply) => {
    const token = process.env.GITHUB_TOKEN;
    const owner = process.env.GITHUB_OWNER;
    const repo = process.env.GITHUB_REPO;
    if (!token || !owner || !repo) {
      return reply.status(503).send({
        error: "github_not_configured",
        message: "Set GITHUB_TOKEN, GITHUB_OWNER, and GITHUB_REPO",
      });
    }
    const pipeline = getActivePipeline(storage);
    const issues = await fetchOpenIssues({ token, owner, repo });
    const results = [];
    for (const issue of issues) {
      const result = ingestIssueSnapshot(storage, pipeline, issue);
      results.push(result);
      const item = listWorkItems(storage).find((row) => row.hostId === issue.hostId);
      if (item?.stageKey?.toLowerCase() === "verify") {
        await syncCiForWorkItem(storage, item.id);
      }
      if (result.action === "review_entered") {
        await publishGateIfReviewEntered(
          storage,
          result.workItemId,
          result.previousStage,
          "review",
        );
      }
    }
    return { synced: issues.length, results };
  });

  app.post<{
    Body: {
      host: string;
      hostId: string;
      title: string;
      body: string;
      labels: string[];
    };
  }>("/api/v1/integrations/github/issues", async (request) => {
    const pipeline = getActivePipeline(storage);
    const snapshot = {
      ...request.body,
      observedAt: new Date().toISOString(),
    };
    const result = ingestIssueSnapshot(storage, pipeline, snapshot);
    if (result.action === "review_entered") {
      await publishGateIfReviewEntered(storage, result.workItemId, result.previousStage, "review");
    }
    return {
      result,
      item: listWorkItems(storage).find((item) => item.hostId === request.body.hostId),
    };
  });

  app.post<{ Body: { name: string; token: string; runnerRole?: string } }>(
    "/api/v1/runners/register",
    async (request, reply) => {
      const setup = process.env.MDT_RUNNER_SETUP_TOKEN;
      const headerToken = bearerToken(request.headers.authorization);
      if (setup && headerToken !== setup) {
        return reply.status(401).send({ error: "invalid_setup_token" });
      }
      const role = request.body.runnerRole ?? "implementer";
      const runner = registerRunner(storage, request.body.name, request.body.token, role);
      return { runnerId: runner.id, runnerRole: runner.runnerRole };
    },
  );

  app.post("/api/v1/runners/heartbeat", async (request, reply) => {
    const token = bearerToken(request.headers.authorization);
    if (!token) return reply.status(401).send({ error: "missing_token" });
    const runner = authenticateRunner(storage, token);
    if (!runner) return reply.status(401).send({ error: "invalid_token" });
    touchRunner(storage, runner.id);
    const assignment = claimNextRun(storage, runner.id);
    return { runnerId: runner.id, assignment };
  });

  app.post<{
    Params: { runId: string };
    Body: {
      status: "succeeded" | "failed";
      sessionId?: string | null;
      totalCostUsd?: number | null;
      headSha?: string | null;
      branch?: string | null;
      workspacePath?: string | null;
      events?: { eventType: string; payload: unknown }[];
      pullRequest?: { url: string; number: number; headSha: string; branch: string };
    };
  }>("/api/v1/runs/:runId/complete", async (request, reply) => {
    const token = bearerToken(request.headers.authorization);
    if (!token) return reply.status(401).send({ error: "missing_token" });
    const runner = authenticateRunner(storage, token);
    if (!runner) return reply.status(401).send({ error: "invalid_token" });
    const run = storage.db
      .prepare(`SELECT work_item_id FROM runs WHERE id = ?`)
      .get(request.params.runId) as { work_item_id: string } | undefined;
    if (!run) return reply.status(404).send({ error: "run_not_found" });
    finishRun(storage, request.params.runId, run.work_item_id, request.body);
    await tryAutoReviewerVerdict(storage, runner, run.work_item_id, request.body.events);
    await syncCiForWorkItem(storage, run.work_item_id);
    return { ok: true };
  });

  app.post("/api/v1/github/installation-token", async (request, reply) => {
    const token = bearerToken(request.headers.authorization);
    if (!token) return reply.status(401).send({ error: "missing_token" });
    if (!authenticateRunner(storage, token)) {
      return reply.status(401).send({ error: "invalid_token" });
    }
    const config = readGitHubAppConfigFromEnv();
    if (!config) {
      return reply.status(503).send({ error: "github_app_not_configured" });
    }
    const installation = await createInstallationAccessToken(config);
    return { token: installation.token, expiresAt: installation.expiresAt };
  });

  app.post<{
    Body: {
      workItemId: string;
      commitSha: string;
      verdict: "pass" | "fail";
      details?: string;
    };
  }>("/api/v1/verdicts", async (request, reply) => {
    const token = bearerToken(request.headers.authorization);
    if (!token) return reply.status(401).send({ error: "missing_token" });
    const runner = authenticateRunner(storage, token);
    if (!runner) return reply.status(401).send({ error: "invalid_token" });
    const result = submitVerdict(
      storage,
      runner,
      request.body.workItemId,
      request.body.commitSha,
      request.body.verdict,
      request.body.details,
    );
    if (!result.ok) return reply.status(403).send({ error: result.error });
    const owner = process.env.GITHUB_OWNER;
    const repo = process.env.GITHUB_REPO;
    if (owner && repo) {
      const gate = canLeaveVerify(storage, request.body.workItemId);
      await publishGateCheck({
        owner,
        repo,
        headSha: request.body.commitSha,
        conclusion: gate.allowed ? "success" : "pending",
      }).catch(() => undefined);
    }
    return { ok: true };
  });

  app.post<{
    Body: {
      workItemId: string;
      number: number;
      url: string;
      headSha: string;
      branch: string;
    };
  }>("/api/v1/smoke/pull-request", async (request, reply) => {
    const setup = process.env.MDT_RUNNER_SETUP_TOKEN;
    const headerToken = bearerToken(request.headers.authorization);
    if (setup && headerToken !== setup) {
      return reply.status(401).send({ error: "invalid_setup_token" });
    }
    upsertPullRequest(storage, {
      workItemId: request.body.workItemId,
      number: request.body.number,
      url: request.body.url,
      headSha: request.body.headSha,
      branch: request.body.branch,
    });
    return { ok: true };
  });

  app.post<{
    Body: {
      workItemId: string;
      headSha: string;
      checks: { name: string; conclusion: string | null; app?: { slug?: string } }[];
    };
  }>("/api/v1/gates/ci", async (request) => {
    refreshCiCacheFromChecks(
      storage,
      request.body.workItemId,
      request.body.headSha,
      request.body.checks,
    );
    const pr = getPullRequest(storage, request.body.workItemId);
    if (pr?.headSha && pr.headSha !== request.body.headSha) {
      recordCiStatus(storage, request.body.workItemId, request.body.headSha, "pending");
    }
    return { ok: true };
  });

  app.get<{ Params: { workItemId: string } }>(
    "/api/v1/work-items/:workItemId/gate",
    async (request) => {
      const gate = canLeaveVerify(storage, request.params.workItemId);
      const pr = getPullRequest(storage, request.params.workItemId);
      const ciChecks =
        pr?.headSha != null
          ? getCiChecksForHead(storage, request.params.workItemId, pr.headSha)
          : [];
      return { gate, pullRequest: pr, ciChecks };
    },
  );

  if (existsSync(staticRoot)) {
    app.register(fastifyStatic, { root: staticRoot, prefix: "/" });
    app.setNotFoundHandler((request, reply) => {
      if (request.method === "GET" && !request.url.startsWith("/api/")) {
        const indexPath = resolve(staticRoot, "index.html");
        if (existsSync(indexPath)) {
          return reply.type("text/html").send(createReadStream(indexPath));
        }
      }
      return reply.status(404).send({ error: "not_found" });
    });
  }

  app.addHook("onClose", async () => {
    storage.db.close();
  });

  return app;
}

export function defaultStaticRoot(): string {
  return resolve(fileURLToPath(import.meta.url), "../../../web/dist");
}
