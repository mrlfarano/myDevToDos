import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { RunAssignment } from "@mydevtodos/core";
import type { HealthStatus } from "@mydevtodos/protocol";
import { executeRun } from "./execute-run.js";
import { sweepStaleWorkspaces } from "./workspace.js";

const VERSION = "0.0.0";
const RUNNER_PORT = Number(process.env.RUNNER_PORT ?? "8081");
const CONTROL_PLANE_URL = (process.env.MDT_CONTROL_PLANE_URL ?? "http://127.0.0.1:8080").replace(
  /\/$/,
  "",
);
const HEARTBEAT_MS = Number(process.env.MDT_HEARTBEAT_MS ?? "5000");
const RUNNER_NAME = process.env.MDT_RUNNER_NAME ?? "local-runner";
const RUNNER_TOKEN = process.env.MDT_RUNNER_TOKEN ?? randomUUID();
const RUNNER_ROLE = process.env.MDT_RUNNER_ROLE ?? "implementer";
// Reviewer runners register with their own secret: a reviewer verdict opens the Verify gate.
const SETUP_TOKEN =
  RUNNER_ROLE === "reviewer"
    ? (process.env.MDT_REVIEWER_SETUP_TOKEN ?? "")
    : (process.env.MDT_RUNNER_SETUP_TOKEN ?? "dev-setup-token");
const STUB_RUNS = process.env.MDT_RUNNER_STUB === "1";

let lastControlPlaneOk = false;
let runnerSessionToken: string | null = null;
/** One run at a time per runner process: a second claim would wait behind the first. */
let busy = false;
let claiming = false;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function api(
  path: string,
  options: { method?: string; body?: unknown; token?: string } = {},
): Promise<Response> {
  const hasBody = options.body !== undefined;
  return fetch(`${CONTROL_PLANE_URL}${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...(hasBody ? { "content-type": "application/json" } : {}),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    body: hasBody ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(120_000),
  });
}

async function ensureRegistered(): Promise<string> {
  if (runnerSessionToken) return runnerSessionToken;
  const response = await api("/api/v1/runners/register", {
    method: "POST",
    token: SETUP_TOKEN,
    body: { name: RUNNER_NAME, token: RUNNER_TOKEN, runnerRole: RUNNER_ROLE },
  });
  if (!response.ok) {
    throw new Error(`runner registration failed: HTTP ${response.status}`);
  }
  runnerSessionToken = RUNNER_TOKEN;
  return RUNNER_TOKEN;
}

async function probeControlPlane(): Promise<boolean> {
  try {
    const response = await api("/health");
    if (!response.ok) return false;
    const body = (await response.json()) as { status?: string };
    return body.status === "ok" || body.status === "degraded";
  } catch {
    return false;
  }
}

/**
 * Posts a run result, retrying while the control plane is unreachable or answering 5xx.
 * A 4xx answer is final: the control plane has refused the result.
 */
async function postRunResult(
  runId: string,
  token: string,
  body: Record<string, unknown>,
  attempts = 8,
): Promise<Response | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    let response: Response | null = null;
    try {
      response = await api(`/api/v1/runs/${runId}/complete`, { method: "POST", token, body });
    } catch {
      response = null;
    }
    if (response && (response.ok || (response.status < 500 && response.status !== 429))) {
      return response;
    }
    await sleep(Math.min(30_000, 2000 * 2 ** attempt));
  }
  return null;
}

async function runAssignment(assignment: RunAssignment, token: string): Promise<void> {
  if (STUB_RUNS) {
    await postRunResult(assignment.runId, token, { status: "succeeded" });
    return;
  }
  console.log(`runner starting run ${assignment.runId} (${assignment.stageKey})`);
  try {
    const result = await executeRun(assignment, token);
    const response = await postRunResult(assignment.runId, token, {
      status: result.status,
      sessionId: result.sessionId,
      totalCostUsd: result.totalCostUsd,
      headSha: result.headSha,
      branch: result.branch,
      workspacePath: result.workspacePath,
      events: result.events,
      pullRequest: result.pullRequest,
      verdict: result.verdict,
    });
    if (!response?.ok) {
      console.error(`run complete not accepted for ${assignment.runId}: HTTP ${response?.status}`);
    }
    console.log(`runner completed run ${assignment.runId}: ${result.status}`);
  } catch (error) {
    console.error(error);
    const response = await postRunResult(assignment.runId, token, { status: "failed" });
    if (!response?.ok) {
      console.error(`run failure not recorded for ${assignment.runId}: HTTP ${response?.status}`);
    }
  }
}

/** Renews the lease of a busy runner without taking a second run. */
async function leaseOnce(): Promise<void> {
  try {
    const token = await ensureRegistered();
    const response = await api("/api/v1/runners/heartbeat?claim=false", { method: "POST", token });
    if (!response.ok) {
      console.error(`lease heartbeat failed: HTTP ${response.status}`);
    }
  } catch (error) {
    console.error(
      `lease heartbeat failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function claimOnce(): Promise<void> {
  if (busy || claiming) return;
  claiming = true;
  try {
    lastControlPlaneOk = await probeControlPlane();
    if (!lastControlPlaneOk) return;
    const token = await ensureRegistered();
    const response = await api("/api/v1/runners/heartbeat", { method: "POST", token });
    if (!response.ok) {
      console.error(`heartbeat failed: HTTP ${response.status}`);
      return;
    }
    const body = (await response.json()) as { assignment?: RunAssignment | null };
    const assignment = body.assignment;
    if (!assignment?.runId) return;
    busy = true;
    runAssignment(assignment, token)
      .catch((error) => console.error(error))
      .finally(() => {
        busy = false;
      });
  } catch (error) {
    console.error(`claim failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    claiming = false;
  }
}

async function heartbeatOnce(): Promise<void> {
  if (busy) await leaseOnce();
  else await claimOnce();
}

export function startRunnerHealthServer() {
  const server = createServer((request, response) => {
    if (request.url !== "/health") {
      response.statusCode = 404;
      response.end(JSON.stringify({ error: "not_found" }));
      return;
    }
    const body: HealthStatus = {
      status: lastControlPlaneOk ? "ok" : "degraded",
      service: "runner",
      version: VERSION,
      checks: { controlPlane: lastControlPlaneOk ? "ok" : "fail" },
    };
    response.statusCode = 200;
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(body));
  });
  server.listen(RUNNER_PORT, "0.0.0.0");
  return server;
}

async function main() {
  startRunnerHealthServer();
  if (!STUB_RUNS) {
    const repoRoot = process.env.MDT_REPO_ROOT ?? process.cwd();
    const swept = await sweepStaleWorkspaces(repoRoot).catch(() => [] as string[]);
    if (swept.length > 0) console.log(`removed ${swept.length} stale run workspace(s)`);
  }
  await heartbeatOnce();
  // Claims never overlap: the next tick starts after the previous claim has finished.
  const loop = async () => {
    await sleep(HEARTBEAT_MS);
    await heartbeatOnce();
    await loop();
  };
  await loop();
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
