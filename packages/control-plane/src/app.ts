import { createReadStream, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import {
  authenticateRunner,
  canLeaveVerify,
  claimNextRun,
  createInstallationAccessToken,
  expireLostRuns,
  finishRun,
  getActivePipeline,
  getCiChecksForHead,
  getPullRequest,
  getReviewerVerdict,
  ingestIssueSnapshot,
  isValidSetupState,
  listRunEvents,
  listRuns,
  listWorkItems,
  loadPipelineFromFile,
  publishGateIfReviewEntered,
  readGitHubAppConfigFromEnv,
  recordCiStatus,
  recordReviewerVerdict,
  refreshCiCacheFromChecks,
  registerRunner,
  resolveRunnerLeaseMs,
  saveGitHubAppSetupState,
  submitVerdict,
  syncCiForWorkItem,
  tokenMatches,
  touchRunner,
  upsertPullRequest,
} from "@mydevtodos/core";
import type { HealthStatus } from "@mydevtodos/protocol";
import { pingStorage, type Storage } from "@mydevtodos/storage";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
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

const SETUP_TOKEN_HINT = "Set MDT_RUNNER_SETUP_TOKEN on the control plane";

/**
 * Operator endpoints (issue ingest, CI cache, smoke helpers, App setup state) change
 * gate evidence. They take the runner setup token as the operator credential, and they
 * refuse to answer when the control plane has none.
 */
async function requireOperator(request: FastifyRequest, reply: FastifyReply): Promise<boolean> {
  const setup = process.env.MDT_RUNNER_SETUP_TOKEN;
  if (!setup) {
    await reply
      .status(503)
      .send({ error: "setup_token_not_configured", message: SETUP_TOKEN_HINT });
    return false;
  }
  if (!tokenMatches(setup, bearerToken(request.headers.authorization))) {
    await reply.status(401).send({ error: "invalid_setup_token" });
    return false;
  }
  return true;
}

export function buildApp(options: AppOptions): FastifyInstance {
  const { storage, staticRoot, pipelinePath } = options;
  const app = Fastify({ logger: true });

  if (pipelinePath && existsSync(pipelinePath)) {
    loadPipelineFromFile(storage, pipelinePath);
  }

  registerGitHubAppCallback(app, storage);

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

  /** The board is public to anyone who can reach the control plane; it stays read-only. */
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
      const verdict =
        pullRequest?.headSha != null
          ? getReviewerVerdict(storage, item.id, pullRequest.headSha)
          : null;
      return { ...item, gate, pullRequest, ciChecks, verdict };
    });
    return { items };
  });
  app.get("/api/v1/runs", async () => ({ runs: listRuns(storage) }));
  app.get<{ Params: { runId: string } }>("/api/v1/runs/:runId/events", async (request) => ({
    events: listRunEvents(storage, request.params.runId),
  }));

  app.post("/api/v1/integrations/github/sync", async (request, reply) => {
    if (!(await requireOperator(request, reply))) return reply;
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
  }>("/api/v1/integrations/github/issues", async (request, reply) => {
    if (!(await requireOperator(request, reply))) return reply;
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
      const role = request.body.runnerRole ?? "implementer";
      const provided = bearerToken(request.headers.authorization);
      // A reviewer verdict can open the Verify gate, so reviewer runners register with a
      // secret that no implementer runner holds.
      const expected =
        role === "reviewer"
          ? process.env.MDT_REVIEWER_SETUP_TOKEN
          : process.env.MDT_RUNNER_SETUP_TOKEN;
      if (!expected) {
        const openRegistration =
          role !== "reviewer" && process.env.MDT_DEV_OPEN_REGISTRATION === "1";
        if (!openRegistration) {
          return reply.status(503).send({
            error:
              role === "reviewer"
                ? "reviewer_setup_token_not_configured"
                : "setup_token_not_configured",
            message:
              role === "reviewer"
                ? "Set MDT_REVIEWER_SETUP_TOKEN on the control plane"
                : SETUP_TOKEN_HINT,
          });
        }
      } else if (!tokenMatches(expected, provided)) {
        return reply.status(401).send({ error: "invalid_setup_token" });
      }
      const runner = registerRunner(storage, request.body.name, request.body.token, role);
      return { runnerId: runner.id, runnerRole: runner.runnerRole };
    },
  );

  app.post<{ Querystring: { claim?: string } }>(
    "/api/v1/runners/heartbeat",
    async (request, reply) => {
      const token = bearerToken(request.headers.authorization);
      if (!token) return reply.status(401).send({ error: "missing_token" });
      const runner = authenticateRunner(storage, token);
      if (!runner) return reply.status(401).send({ error: "invalid_token" });
      touchRunner(storage, runner.id);
      expireLostRuns(storage, resolveRunnerLeaseMs());
      // A busy runner sends ?claim=false to renew its lease without taking a second run.
      const assignment = request.query.claim === "false" ? null : claimNextRun(storage, runner.id);
      return { runnerId: runner.id, assignment };
    },
  );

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
      pullRequest?: {
        url: string;
        number: number;
        headSha: string;
        branch: string;
        base?: string | null;
      };
      verdict?: { verdict: "pass" | "fail"; commitSha: string; details?: string };
    };
  }>("/api/v1/runs/:runId/complete", async (request, reply) => {
    const token = bearerToken(request.headers.authorization);
    if (!token) return reply.status(401).send({ error: "missing_token" });
    const runner = authenticateRunner(storage, token);
    if (!runner) return reply.status(401).send({ error: "invalid_token" });
    const run = storage.db
      .prepare(`SELECT work_item_id, runner_id FROM runs WHERE id = ?`)
      .get(request.params.runId) as { work_item_id: string; runner_id: string | null } | undefined;
    if (!run) return reply.status(404).send({ error: "run_not_found" });
    if (run.runner_id !== runner.id) {
      return reply.status(403).send({ error: "run_not_owned" });
    }
    finishRun(storage, request.params.runId, run.work_item_id, request.body);
    // The verdict is an explicit field bound to a commit; nothing is inferred from transcript text.
    const verdict = recordReviewerVerdict(storage, runner, run.work_item_id, request.body.verdict);
    await syncCiForWorkItem(storage, run.work_item_id);
    return verdict?.accepted ? { ok: true, verdict } : { ok: true };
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
    await syncCiForWorkItem(storage, request.body.workItemId);
    return { ok: true };
  });

  app.post<{ Body: { state: string } }>(
    "/api/v1/github/app-setup/state",
    async (request, reply) => {
      if (!(await requireOperator(request, reply))) return reply;
      if (!isValidSetupState(request.body?.state)) {
        return reply.status(400).send({ error: "invalid_state" });
      }
      const saved = saveGitHubAppSetupState(storage, request.body.state);
      return { ok: true, expiresAt: saved.expiresAt };
    },
  );

  app.post<{
    Body: {
      workItemId: string;
      number: number;
      url: string;
      headSha: string;
      branch: string;
      base?: string | null;
    };
  }>("/api/v1/smoke/pull-request", async (request, reply) => {
    if (!(await requireOperator(request, reply))) return reply;
    upsertPullRequest(storage, {
      workItemId: request.body.workItemId,
      number: request.body.number,
      url: request.body.url,
      headSha: request.body.headSha,
      branch: request.body.branch,
      base: request.body.base ?? null,
    });
    return { ok: true };
  });

  app.post<{
    Body: {
      workItemId: string;
      headSha: string;
      checks: { name: string; conclusion: string | null; app?: { slug?: string } }[];
    };
  }>("/api/v1/gates/ci", async (request, reply) => {
    if (!(await requireOperator(request, reply))) return reply;
    // With a GitHub App configured the control plane reads check runs itself.
    // Evidence that can be read from GitHub is never taken from a caller.
    if (readGitHubAppConfigFromEnv()) {
      return reply.status(409).send({
        error: "ci_ingest_disabled",
        message: "CI status is read from GitHub through the GitHub App.",
      });
    }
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
      const verdict =
        pr?.headSha != null
          ? getReviewerVerdict(storage, request.params.workItemId, pr.headSha)
          : null;
      return { gate, pullRequest: pr, ciChecks, verdict };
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
