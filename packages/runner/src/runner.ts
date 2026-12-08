import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { HealthStatus } from "@mydevtodos/protocol";
import { executeRun } from "./execute-run.js";

const VERSION = "0.0.0";
const RUNNER_PORT = Number(process.env.RUNNER_PORT ?? "8081");
const CONTROL_PLANE_URL = (process.env.MDT_CONTROL_PLANE_URL ?? "http://127.0.0.1:8080").replace(
  /\/$/,
  "",
);
const HEARTBEAT_MS = Number(process.env.MDT_HEARTBEAT_MS ?? "5000");
const RUNNER_NAME = process.env.MDT_RUNNER_NAME ?? "local-runner";
const RUNNER_TOKEN = process.env.MDT_RUNNER_TOKEN ?? randomUUID();
const SETUP_TOKEN = process.env.MDT_RUNNER_SETUP_TOKEN ?? "dev-setup-token";
const RUNNER_ROLE = process.env.MDT_RUNNER_ROLE ?? "implementer";
const STUB_RUNS = process.env.MDT_RUNNER_STUB === "1";

let lastControlPlaneOk = false;
let runnerSessionToken: string | null = null;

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

async function completeAssignment(
  runId: string,
  token: string,
  body: Record<string, unknown>,
): Promise<void> {
  const response = await api(`/api/v1/runs/${runId}/complete`, {
    method: "POST",
    token,
    body,
  });
  if (!response.ok) {
    throw new Error(`run complete failed: HTTP ${response.status}`);
  }
}

async function runAssignment(
  assignment: {
    runId: string;
    workItemId: string;
    stageKey: string;
    role: string | null;
    hostId: string;
    title: string;
    body: string;
  },
  token: string,
): Promise<void> {
  if (STUB_RUNS) {
    await completeAssignment(assignment.runId, token, { status: "succeeded" });
    return;
  }
  console.log(`runner starting run ${assignment.runId} (${assignment.stageKey})`);
  try {
    const result = await executeRun(assignment, token);
    await completeAssignment(assignment.runId, token, {
      status: result.status,
      sessionId: result.sessionId,
      totalCostUsd: result.totalCostUsd,
      headSha: result.headSha,
      branch: result.branch,
      workspacePath: result.workspacePath,
      events: result.events,
      pullRequest: result.pullRequest,
    });
    console.log(`runner completed run ${assignment.runId}: ${result.status}`);
  } catch (error) {
    console.error(error);
    await completeAssignment(assignment.runId, token, { status: "failed" });
  }
}

async function heartbeatOnce(): Promise<void> {
  lastControlPlaneOk = await probeControlPlane();
  if (!lastControlPlaneOk) return;
  const token = await ensureRegistered();
  const response = await api("/api/v1/runners/heartbeat", { method: "POST", token });
  if (!response.ok) {
    console.error(`heartbeat failed: HTTP ${response.status}`);
    return;
  }
  const body = (await response.json()) as {
    assignment?: {
      runId: string;
      workItemId: string;
      stageKey: string;
      role: string | null;
      hostId: string;
      title: string;
      body: string;
    } | null;
  };
  if (body.assignment?.runId) {
    await runAssignment(body.assignment, token);
  }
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
  await heartbeatOnce();
  setInterval(() => {
    heartbeatOnce().catch((error) => console.error(error));
  }, HEARTBEAT_MS);
  console.log(
    `runner (${RUNNER_ROLE}) listening on :${RUNNER_PORT}, control plane at ${CONTROL_PLANE_URL}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
