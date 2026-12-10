import { createReadStream, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import type { FinishOutcome, VerdictOutcome } from "@mydevtodos/core";
import {
  archiveWorkItem,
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
  hasVerdict,
  ingestIssueSnapshot,
  isValidSetupState,
  listRunEvents,
  listRunners,
  listRuns,
  listWorkItems,
  loadPipelineFromFile,
  publishGateIfReviewEntered,
  RunnerRegistrationError,
  readGitHubAppConfigFromEnv,
  recordCiStatus,
  recordReviewerVerdict,
  refreshCiCacheFromChecks,
  registerRunner,
  renewRunLease,
  resolveRunnerLeaseMs,
  revokeRunner,
  saveGitHubAppSetupState,
  servedRepositoryScope,
  syncCiForWorkItem,
  TOKEN_PERMISSIONS,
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
 * Operator endpoints (issue ingest, CI cache, runner administration, smoke helpers, App
 * setup state) change gate evidence. They take the runner setup token as the operator
 * credential, and they refuse to answer when the control plane has none.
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
/**
 * The board is readable by anyone who can reach the control plane unless
 * MDT_BOARD_TOKEN is set; then the same token is required on every read route.
 */
async function requireBoardReader(request: FastifyRequest, reply: FastifyReply): Promise<boolean> {
  const expected = process.env.MDT_BOARD_TOKEN;
  if (!expected) return true;
  if (!tokenMatches(expected, bearerToken(request.headers.authorization))) {
    await reply.status(401).send({ error: "invalid_board_token" });
    return false;
  }
  return true;
}
function gateView(storage: Storage, workItemId: string) {
  const pullRequest = getPullRequest(storage, workItemId);
  const headSha = pullRequest?.headSha ?? null;
  return {
    gate: canLeaveVerify(storage, workItemId),
    pullRequest,
    ciChecks: headSha !== null ? getCiChecksForHead(storage, workItemId, headSha) : [],
    verdict: headSha !== null ? getReviewerVerdict(storage, workItemId, headSha) : null,
  };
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
  app.get("/api/v1/work-items", async (request, reply) => {
    if (!(await requireBoardReader(request, reply))) return reply;
    const items = listWorkItems(storage).map((item) => {
      const stage = item.stageKey?.toLowerCase();
      if (stage !== "verify" && stage !== "review") return item;
      return { ...item, ...gateView(storage, item.id) };
    });
    return { items };
  });
  app.get("/api/v1/runs", async (request, reply) => {
    if (!(await requireBoardReader(request, reply))) return reply;
    return { runs: listRuns(storage) };
  });
  app.get<{ Params: { runId: string } }>("/api/v1/runs/:runId/events", async (request, reply) => {
    if (!(await requireBoardReader(request, reply))) return reply;
    return { events: listRunEvents(storage, request.params.runId) };
  });
  app.post("/api/v1/integrations/github/sync", async (request, reply) => {
    if (!(await requireOperator(request, reply))) return reply;
    const owner = process.env.GITHUB_OWNER;
    const repo = process.env.GITHUB_REPO;
    if (!owner || !repo) {
      return reply.status(503).send({
        error: "github_not_configured",
        message: "Set GITHUB_OWNER and GITHUB_REPO, and GITHUB_TOKEN or the GitHub App",
      });
    }
    // Issues need the `issues` permission; the App read is used when it has it.
    let token: string | undefined = process.env.GITHUB_TOKEN || undefined;
    if (!token) {
      const app = readGitHubAppConfigFromEnv();
      if (app) {
        try {
          token = (
            await createInstallationAccessToken(app, {
              permissions: TOKEN_PERMISSIONS.issueSync,
              ...servedRepositoryScope(),
            })
          ).token;
        } catch {
          token = undefined;
        }
      }
    }
    if (!token) {
      return reply.status(503).send({
        error: "github_not_configured",
        message: "Set GITHUB_TOKEN, or configure the GitHub App with the issues permission",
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
      // secret that no implementer runner holds. An implementer runner registers with
      // its own secret when one is set (MDT_IMPLEMENTER_SETUP_TOKEN): the operator token
      // authorizes administration too, and a runner host should not hold it.
      const expected =
        role === "reviewer"
          ? process.env.MDT_REVIEWER_SETUP_TOKEN
          : (process.env.MDT_IMPLEMENTER_SETUP_TOKEN ?? process.env.MDT_RUNNER_SETUP_TOKEN);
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
                : "Set MDT_IMPLEMENTER_SETUP_TOKEN (runner registration only) or MDT_RUNNER_SETUP_TOKEN (registration and operator routes) on the control plane",
          });
        }
      } else if (!tokenMatches(expected, provided)) {
        return reply.status(401).send({ error: "invalid_setup_token" });
      }
      if (!request.body?.name || !request.body?.token) {
        return reply.status(400).send({ error: "name_and_token_required" });
      }
      try {
        const runner = registerRunner(storage, request.body.name, request.body.token, role);
        return { runnerId: runner.id, runnerRole: runner.runnerRole };
      } catch (error) {
        if (error instanceof RunnerRegistrationError) {
          return reply.status(error.code === "role_mismatch" ? 409 : 403).send({
            error: error.code,
          });
        }
        throw error;
      }
    },
  );
  app.get("/api/v1/runners", async (request, reply) => {
    if (!(await requireOperator(request, reply))) return reply;
    return { runners: listRunners(storage) };
  });
  app.delete<{ Params: { runnerId: string } }>(
    "/api/v1/runners/:runnerId",
    async (request, reply) => {
      if (!(await requireOperator(request, reply))) return reply;
      const result = revokeRunner(storage, request.params.runnerId);
      if (!result) return reply.status(404).send({ error: "runner_not_found" });
      return { ok: true, revoked: true, failedRuns: result.failedRuns };
    },
  );
  app.post<{ Params: { workItemId: string } }>(
    "/api/v1/work-items/:workItemId/archive",
    async (request, reply) => {
      if (!(await requireOperator(request, reply))) return reply;
      if (!archiveWorkItem(storage, request.params.workItemId)) {
        return reply.status(404).send({ error: "work_item_not_found" });
      }
      return { ok: true };
    },
  );
  app.post<{
    Querystring: { claim?: string };
    Body: { runId?: string; workItemId?: string };
  }>("/api/v1/runners/heartbeat", async (request, reply) => {
    const token = bearerToken(request.headers.authorization);
    if (!token) return reply.status(401).send({ error: "missing_token" });
    const runner = authenticateRunner(storage, token);
    if (!runner) return reply.status(401).send({ error: "invalid_token" });
    const leaseMs = resolveRunnerLeaseMs();
    // Runs whose lease ended are failed before this runner is touched, so one heartbeat
    // cannot keep a lost run alive, and the timer in bootstrap does the same without a
    // heartbeat.
    expireLostRuns(storage, leaseMs);
    touchRunner(storage, runner.id);
    // A run's lease is renewed only by the heartbeat of the runner that owns it and
    // that names the run.
    const runId = request.body?.runId;
    const leaseRenewed =
      typeof runId === "string" && runId
        ? renewRunLease(storage, runId, runner.id, leaseMs)
        : false;
    // A busy runner sends ?claim=false to renew without taking a second run. A runner
    // that asks for one item's work gets only that; anything else stays queued.
    const requested = request.body?.workItemId;
    const workItemId = typeof requested === "string" && requested ? requested : undefined;
    const assignment =
      request.query.claim === "false"
        ? null
        : claimNextRun(storage, runner.id, { workItemId, leaseMs });
    return { runnerId: runner.id, assignment, leaseRenewed };
  });
  app.post<{
    Params: { runId: string };
    Body: {
      status: "succeeded" | "failed";
      blockedReason?: string | null;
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
      verdict?: {
        verdict: "pass" | "fail";
        commitSha: string;
        details?: string;
        criteriaSha256?: string;
      };
    };
  }>(
    "/api/v1/runs/:runId/complete",
    {
      // Transcripts of long runs are large; the default 1 MiB body limit would drop them.
      bodyLimit: 32 * 1024 * 1024,
    },
    async (request, reply) => {
      const token = bearerToken(request.headers.authorization);
      if (!token) return reply.status(401).send({ error: "missing_token" });
      const runner = authenticateRunner(storage, token);
      if (!runner) return reply.status(401).send({ error: "invalid_token" });
      const run = storage.db
        .prepare(`SELECT work_item_id, runner_id, head_sha, role FROM runs WHERE id = ?`)
        .get(request.params.runId) as
        | {
            work_item_id: string;
            runner_id: string | null;
            head_sha: string | null;
            role: string | null;
          }
        | undefined;
      if (!run) return reply.status(404).send({ error: "run_not_found" });
      if (run.runner_id !== runner.id) {
        return reply.status(403).send({ error: "run_not_owned" });
      }
      // The verdict is an explicit field bound to a commit; nothing is inferred from
      // transcript text. A verdict counts only from a successful run for the commit and
      // criteria the runner was handed, which the run row records. It is stored in the
      // same transaction as the run's end, so a result is never half-recorded; a
      // redelivered result repairs a verdict that is missing altogether and never
      // replaces one that another run recorded for this commit meanwhile.
      const stored: { verdict: VerdictOutcome | null } = { verdict: null };
      const outcome = finishRun(
        storage,
        request.params.runId,
        run.work_item_id,
        request.body,
        (result) => {
          const input = request.body.verdict;
          if (!input) return;
          if (result.duplicate) {
            if (result.status !== "succeeded") return;
            if (
              typeof input.commitSha === "string" &&
              hasVerdict(storage, run.work_item_id, input.commitSha, "reviewer")
            ) {
              return;
            }
          }
          stored.verdict = recordReviewerVerdict(storage, runner, run.work_item_id, input, {
            runId: request.params.runId,
          });
        },
      );
      if (!outcome.ok) {
        const httpStatus: Record<Extract<FinishOutcome, { ok: false }>["error"], number> = {
          run_not_found: 404,
          invalid_payload: 400,
          run_already_finished: 409,
          run_lease_expired: 409,
        };
        return reply
          .status(httpStatus[outcome.error])
          .send({ error: outcome.error, status: outcome.status });
      }
      if (outcome.duplicate) return { ok: true, duplicate: true };
      await syncCiForWorkItem(storage, run.work_item_id);
      return stored.verdict?.accepted ? { ok: true, verdict: stored.verdict } : { ok: true };
    },
  );
  app.post("/api/v1/github/installation-token", async (request, reply) => {
    const token = bearerToken(request.headers.authorization);
    if (!token) return reply.status(401).send({ error: "missing_token" });
    const runner = authenticateRunner(storage, token);
    if (!runner) return reply.status(401).send({ error: "invalid_token" });
    // A runner gets an installation token only while it is executing a run, never for
    // merely being registered, and the token is narrowed to what that run needs: a
    // reviewer reads, an implementer writes branches and pull requests. A run whose
    // lease ran out is no run of this runner's, before the next sweep marks it. A run
    // from before leases were recorded has no deadline of its own: it counts while
    // its runner is alive (not revoked, seen within the lease time), as the sweep
    // judges it.
    const now = new Date();
    const active = storage.db
      .prepare(
        `SELECT r.role FROM runs r
         JOIN runners ru ON ru.id = r.runner_id
         WHERE r.runner_id = ? AND r.status = 'running'
           AND (r.lease_expires_at > ?
                OR (r.lease_expires_at IS NULL AND ru.revoked = 0 AND ru.last_seen_at > ?))
         ORDER BY r.updated_at DESC LIMIT 1`,
      )
      .get(
        runner.id,
        now.toISOString(),
        new Date(now.getTime() - resolveRunnerLeaseMs()).toISOString(),
      ) as { role: string | null } | undefined;
    if (!active) {
      return reply.status(403).send({ error: "no_active_run" });
    }
    const config = readGitHubAppConfigFromEnv();
    if (!config) {
      return reply.status(503).send({ error: "github_app_not_configured" });
    }
    try {
      const installation = await createInstallationAccessToken(config, {
        permissions:
          active.role === "reviewer"
            ? TOKEN_PERMISSIONS.reviewerRun
            : TOKEN_PERMISSIONS.implementerRun,
        ...servedRepositoryScope(),
      });
      return { token: installation.token, expiresAt: installation.expiresAt };
    } catch (error) {
      // GitHub refused the narrowed token (an App without the needed permission, or a
      // repository it cannot see). The reason is for the operator; no token exists.
      return reply.status(502).send({
        error: "installation_token_refused",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });

  // Operator check that the GitHub App is configured and its key is accepted. The token
  // is minted and dropped; it never leaves the process.
  app.post("/api/v1/github/app-check", async (request, reply) => {
    if (!(await requireOperator(request, reply))) return reply;
    const config = readGitHubAppConfigFromEnv();
    if (!config) {
      return reply.status(503).send({ error: "github_app_not_configured" });
    }
    try {
      const installation = await createInstallationAccessToken(config, {
        permissions: TOKEN_PERMISSIONS.controlPlane,
        ...servedRepositoryScope(),
      });
      return { ok: true, expiresAt: installation.expiresAt };
    } catch (error) {
      return reply.status(502).send({
        error: "github_app_unreachable",
        message: error instanceof Error ? error.message : String(error),
      });
    }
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
    // Standalone verdicts are the fallback for a runner that could not deliver the run
    // result. They are accepted only from a reviewer whose own run on the item finished
    // successfully, and they are bound to that run and its candidate like a verdict that
    // arrived with the result.
    const run = storage.db
      .prepare(
        `SELECT id, head_sha FROM runs WHERE runner_id = ? AND work_item_id = ? AND status = 'succeeded' AND role = 'reviewer' ORDER BY updated_at DESC LIMIT 1`,
      )
      .get(runner.id, request.body.workItemId) as
      | { id: string; head_sha: string | null }
      | undefined;
    if (!run) {
      const unfinished = storage.db
        .prepare(
          `SELECT COUNT(*) AS n FROM runs WHERE runner_id = ? AND work_item_id = ? AND status = 'running' AND role = 'reviewer'`,
        )
        .get(runner.id, request.body.workItemId) as { n: number };
      return reply
        .status(403)
        .send({ error: unfinished.n > 0 ? "reviewer_run_not_finished" : "no_reviewer_run" });
    }
    if (hasVerdict(storage, request.body.workItemId, request.body.commitSha, "reviewer")) {
      // One decision per commit: a standalone write never replaces a recorded verdict.
      return reply.status(409).send({ error: "verdict_exists" });
    }
    const result = recordReviewerVerdict(
      storage,
      runner,
      request.body.workItemId,
      {
        verdict: request.body.verdict,
        commitSha: request.body.commitSha,
        details: request.body.details,
      },
      { runId: run.id },
    );
    if (!result?.accepted) return reply.status(403).send({ error: result?.reason ?? "refused" });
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
      /** The caller's word that the check suites finished; without it nothing is a success. */
      suitesCompleted?: boolean;
      suitesFailed?: boolean;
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
    // Check runs alone do not make a success: a suite that is still running has
    // check runs too. The caller states that the suites completed; otherwise the
    // evaluation stays pending, as it does for a suite read from GitHub.
    refreshCiCacheFromChecks(
      storage,
      request.body.workItemId,
      request.body.headSha,
      request.body.checks,
      {
        suitesCompleted: request.body.suitesCompleted === true,
        suitesFailed: request.body.suitesFailed === true,
      },
    );
    const pr = getPullRequest(storage, request.body.workItemId);
    if (pr?.headSha && pr.headSha !== request.body.headSha) {
      recordCiStatus(storage, request.body.workItemId, request.body.headSha, "pending");
    }
    return { ok: true };
  });
  app.get<{ Params: { workItemId: string } }>(
    "/api/v1/work-items/:workItemId/gate",
    async (request, reply) => {
      if (!(await requireBoardReader(request, reply))) return reply;
      return gateView(storage, request.params.workItemId);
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
