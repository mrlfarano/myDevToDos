import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { RunAssignment } from "@mydevtodos/core";
import type { HealthStatus } from "@mydevtodos/protocol";
import { assertPublishMode, executeRun } from "./execute-run.js";
import { sweepStaleWorkspaces } from "./workspace.js";

const VERSION = "0.0.0";
const RUNNER_PORT = Number(process.env.RUNNER_PORT ?? "8081");
const CONTROL_PLANE_URL = (process.env.MDT_CONTROL_PLANE_URL ?? "http://127.0.0.1:8080").replace(
  /\/$/,
  "",
);
const HEARTBEAT_MS = Number(process.env.MDT_HEARTBEAT_MS ?? "5000");
const RUNNER_NAME = process.env.MDT_RUNNER_NAME ?? "local-runner";
/** Stable across restarts when set: the runner resumes its registered identity. */
const RUNNER_TOKEN = process.env.MDT_RUNNER_TOKEN ?? randomUUID();
const RUNNER_ROLE = process.env.MDT_RUNNER_ROLE ?? "implementer";
// Reviewer runners register with their own secret: a reviewer verdict opens the Verify
// gate. An implementer runner registers with a secret of its own when one is set
// (MDT_IMPLEMENTER_SETUP_TOKEN); the operator token (MDT_RUNNER_SETUP_TOKEN) also opens
// the operator routes, so a runner host should not hold it. The development default is
// used only when the control plane was told to accept open registration.
const IMPLEMENTER_SETUP_TOKEN =
  process.env.MDT_IMPLEMENTER_SETUP_TOKEN ??
  process.env.MDT_RUNNER_SETUP_TOKEN ??
  (process.env.MDT_DEV_OPEN_REGISTRATION === "1" ? "dev-setup-token" : "");
const SETUP_TOKEN =
  RUNNER_ROLE === "reviewer"
    ? (process.env.MDT_REVIEWER_SETUP_TOKEN ?? "")
    : IMPLEMENTER_SETUP_TOKEN;
const SETUP_TOKEN_NAME =
  RUNNER_ROLE === "reviewer"
    ? "MDT_REVIEWER_SETUP_TOKEN"
    : process.env.MDT_IMPLEMENTER_SETUP_TOKEN
      ? "MDT_IMPLEMENTER_SETUP_TOKEN"
      : "MDT_RUNNER_SETUP_TOKEN";
const STUB_RUNS = process.env.MDT_RUNNER_STUB === "1";
/**
 * Every run result is written here before its first delivery attempt. A result the
 * control plane has not taken yet stays in the directory and is delivered again on the
 * next tick, before the runner takes new work. The directory belongs to one runner
 * identity at one control plane: runners sharing a machine, or one name against two
 * control planes, never deliver each other's results. The digest covers the name as
 * given and the control plane's address, so two names that read alike after the
 * characters unsafe for a directory are replaced still get two directories.
 */
const OUTBOX_DIR = join(
  process.env.MDT_RUNNER_OUTBOX ?? join(tmpdir(), "mydevtodos-runner-outbox"),
  `${RUNNER_NAME.replace(/[^A-Za-z0-9_.-]+/g, "-") || "runner"}-${createHash("sha256")
    .update(`${RUNNER_NAME}\n${CONTROL_PLANE_URL}`)
    .digest("hex")
    .slice(0, 12)}`,
);
/** Results the control plane refused for good, kept as the record of that work. */
const REFUSED_DIR = join(OUTBOX_DIR, "refused");

/** A condition the runner cannot recover from by retrying. */
class FatalRunnerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FatalRunnerError";
  }
}

let lastControlPlaneOk = false;
let runnerSessionToken: string | null = null;
/** One run at a time per runner process: a second claim would wait behind the first. */
let busy = false;
let claiming = false;
/** The run this runner is executing; its lease is renewed while the runner is busy. */
let activeRunId: string | null = null;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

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

async function errorCode(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { error?: unknown };
    return typeof body.error === "string" ? body.error : null;
  } catch {
    return null;
  }
}

async function ensureRegistered(): Promise<string> {
  if (runnerSessionToken) return runnerSessionToken;
  const response = await api("/api/v1/runners/register", {
    method: "POST",
    token: SETUP_TOKEN,
    body: { name: RUNNER_NAME, token: RUNNER_TOKEN, runnerRole: RUNNER_ROLE },
  });
  if (!response.ok) {
    const code = await errorCode(response);
    if (response.status === 403 && code === "runner_revoked") {
      throw new FatalRunnerError(
        "This runner's token was revoked by an operator. Unset MDT_RUNNER_TOKEN so that the runner registers again, or generate a new token.",
      );
    }
    if (response.status === 409 && code === "role_mismatch") {
      throw new FatalRunnerError(
        `This runner's saved token belongs to a runner with another role. Unset MDT_RUNNER_TOKEN to register again as ${RUNNER_ROLE}.`,
      );
    }
    if (response.status === 503 || response.status === 401) {
      throw new FatalRunnerError(
        `The control plane refused the registration (HTTP ${response.status}${code ? `, ${code}` : ""}). Check ${SETUP_TOKEN_NAME} on the runner and on the control plane, and MDT_RUNNER_ROLE.`,
      );
    }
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

type Delivery = { final: boolean; status: number | null };

/** One delivery attempt of a run result. */
async function deliverOnce(
  runId: string,
  token: string,
  body: Record<string, unknown>,
): Promise<Delivery> {
  let response: Response | null = null;
  try {
    response = await api(`/api/v1/runs/${runId}/complete`, { method: "POST", token, body });
  } catch {
    return { final: false, status: null };
  }
  if (response.ok || response.status === 409) return { final: true, status: response.status };
  if (response.status === 429 || response.status >= 500) {
    return { final: false, status: response.status };
  }
  // Any other 4xx is a refusal the control plane will repeat: unknown run, not the
  // owner, revoked credential. Retrying would only hide the real state.
  return { final: true, status: response.status };
}

/**
 * Posts a run result, retrying while the control plane is unreachable or answering 5xx.
 * A final refusal is returned as such.
 */
async function postRunResult(
  runId: string,
  token: string,
  body: Record<string, unknown>,
  attempts = 8,
): Promise<Delivery> {
  let delivery: Delivery = { final: false, status: null };
  for (let attempt = 0; attempt < attempts; attempt++) {
    delivery = await deliverOnce(runId, token, body);
    if (delivery.final) return delivery;
    await sleep(Math.min(30_000, 2000 * 2 ** attempt));
  }
  return delivery;
}

/**
 * An accepted result leaves the outbox. Anything else moves to `refused/`: a refusal
 * the control plane will repeat, or the answer that the run is already finished (HTTP
 * 409), which says nothing about whether it holds THIS result. Deleting either would
 * erase the only record of the work.
 */
async function settleDelivered(file: string, runId: string, delivery: Delivery): Promise<void> {
  if (delivery.status === 200) {
    await rm(file, { force: true });
    console.log(`delivered a stored result for run ${runId}`);
    return;
  }
  await mkdir(REFUSED_DIR, { recursive: true, mode: 0o700 });
  const kept = join(REFUSED_DIR, basename(file));
  await rename(file, kept).catch(() => undefined);
  console.warn(
    `run complete for ${runId} was not taken (HTTP ${delivery.status}); the result is kept at ${kept}`,
  );
}

async function saveToOutbox(runId: string, body: Record<string, unknown>): Promise<string | null> {
  try {
    await mkdir(OUTBOX_DIR, { recursive: true, mode: 0o700 });
    const file = join(OUTBOX_DIR, `${Date.now()}-${runId}.json`);
    // Written under a temporary name and renamed into place: a crash never leaves a
    // half-written entry that a later replay would read as the result of a run.
    const partial = `${file}.${process.pid}.tmp`;
    await writeFile(partial, JSON.stringify({ runId, body }), { mode: 0o600 });
    await rename(partial, file);
    return file;
  } catch (error) {
    console.error(`could not write the outbox: ${describe(error)}`);
    return null;
  }
}

/**
 * Delivers results an earlier tick could not get through, oldest first. Stops at the
 * first result the control plane still does not take; the caller then takes no new
 * run, so undelivered results do not pile up behind fresh work.
 */
async function replayOutbox(): Promise<void> {
  let names: string[];
  try {
    names = (await readdir(OUTBOX_DIR)).filter((name) => name.endsWith(".json")).sort();
  } catch {
    return;
  }
  for (const name of names) {
    const file = join(OUTBOX_DIR, name);
    let runId: string;
    let body: Record<string, unknown>;
    try {
      const parsed = JSON.parse(await readFile(file, "utf8")) as {
        runId?: unknown;
        body?: unknown;
      };
      if (typeof parsed.runId !== "string" || typeof parsed.body !== "object" || !parsed.body) {
        throw new Error("not a run result");
      }
      runId = parsed.runId;
      body = parsed.body as Record<string, unknown>;
    } catch (error) {
      // Set aside, not deleted: what it holds is still the record of a run.
      console.error(`outbox entry ${name} is unreadable and was set aside: ${describe(error)}`);
      await mkdir(REFUSED_DIR, { recursive: true, mode: 0o700 });
      await rename(file, join(REFUSED_DIR, `${name}.unreadable`)).catch(() => undefined);
      continue;
    }
    const delivery = await deliverOnce(runId, RUNNER_TOKEN, body);
    if (delivery.final) {
      await settleDelivered(file, runId, delivery);
      continue;
    }
    console.error(
      `a stored result for run ${runId} is still undelivered (HTTP ${delivery.status})`,
    );
    throw new OutboxUndeliveredError();
  }
}

export { replayOutbox };

class OutboxUndeliveredError extends Error {
  constructor() {
    super("outbox not drained");
    this.name = "OutboxUndeliveredError";
  }
}

async function deliverResult(
  runId: string,
  token: string,
  body: Record<string, unknown>,
): Promise<void> {
  const fitted = fitResultBody(body);
  if (fitted !== body) {
    console.warn(
      `run ${runId}: the result was longer than ${MAX_RESULT_BYTES} bytes; ${String(fitted.eventsDropped)} of its oldest events were left out`,
    );
  }
  body = fitted;
  const file = await saveToOutbox(runId, body);
  const delivery = await postRunResult(runId, token, body);
  if (delivery.final) {
    if (file) await settleDelivered(file, runId, delivery).catch(() => undefined);
    if (!file && delivery.status !== 200) {
      console.warn(
        `run complete for ${runId} was not taken (HTTP ${delivery.status}) and could not be written to the outbox`,
      );
    }
    return;
  }
  console.error(
    `run complete for ${runId} not accepted (HTTP ${delivery.status}); the result stays in the outbox for redelivery${file ? `: ${file}` : ""}`,
  );
}

/** The control plane takes at most 32 MiB per result; a longer transcript is trimmed from its oldest events. */
const MAX_RESULT_BYTES = 30 * 1024 * 1024;
/** Fits a run result under the limit by dropping its oldest events, and says how many. */
export function fitResultBody(body: Record<string, unknown>): Record<string, unknown> {
  const events = Array.isArray(body.events) ? (body.events as unknown[]) : null;
  if (!events) return body;
  let dropped = 0;
  let fitted = body;
  while (
    Buffer.byteLength(JSON.stringify(fitted)) > MAX_RESULT_BYTES &&
    events.length - dropped > 1
  ) {
    dropped = Math.min(events.length - 1, dropped + Math.max(1, Math.ceil(events.length / 8)));
    fitted = { ...body, events: events.slice(dropped), eventsDropped: dropped };
  }
  if (Buffer.byteLength(JSON.stringify(fitted)) > MAX_RESULT_BYTES) {
    // One event alone is over the limit. Its content cannot be delivered; what says
    // so is small, and the run still gets its completion.
    const last = events[events.length - 1];
    fitted = {
      ...body,
      events: [
        {
          eventType: "run.events_truncated",
          payload: {
            message: `the last ${dropped + 1} events did not fit in ${MAX_RESULT_BYTES} bytes; the last one was cut (${Buffer.byteLength(JSON.stringify(last ?? null))} bytes)`,
            dropped: dropped + 1,
          },
        },
      ],
      eventsDropped: events.length,
    };
  }
  return fitted;
}

async function runAssignment(assignment: RunAssignment, token: string): Promise<void> {
  if (STUB_RUNS) {
    await deliverResult(assignment.runId, token, { status: "succeeded" });
    return;
  }
  console.log(`runner starting run ${assignment.runId} (${assignment.stageKey})`);
  try {
    const result = await executeRun(assignment, token);
    await deliverResult(assignment.runId, token, {
      status: result.status,
      blockedReason: result.blockedReason,
      sessionId: result.sessionId,
      totalCostUsd: result.totalCostUsd,
      headSha: result.headSha,
      branch: result.branch,
      workspacePath: result.workspacePath,
      events: result.events,
      pullRequest: result.pullRequest,
      // The verdict carries the criteria the run was given: the control plane stores it
      // only while those are still the item's authorized criteria.
      verdict: result.verdict
        ? { ...result.verdict, criteriaSha256: assignment.criteriaSha256 }
        : undefined,
    });
    console.log(`runner completed run ${assignment.runId}: ${result.status}`);
  } catch (error) {
    console.error(error);
    await deliverResult(assignment.runId, token, {
      status: "failed",
      blockedReason: "runner_error",
    });
  }
}

/** Renews the lease of the running run without taking a second one. */
async function leaseOnce(runId: string | null): Promise<void> {
  try {
    const token = await ensureRegistered();
    const response = await api("/api/v1/runners/heartbeat?claim=false", {
      method: "POST",
      token,
      body: runId ? { runId } : undefined,
    });
    if (!response.ok) {
      console.error(`lease heartbeat failed: HTTP ${response.status}`);
    }
  } catch (error) {
    console.error(`lease heartbeat failed: ${describe(error)}`);
  }
}

async function claimOnce(): Promise<void> {
  if (busy || claiming) return;
  claiming = true;
  try {
    lastControlPlaneOk = await probeControlPlane();
    if (!lastControlPlaneOk) return;
    const token = await ensureRegistered();
    await replayOutbox().catch((error: unknown) => {
      if (!(error instanceof OutboxUndeliveredError)) console.error(describe(error));
      // Results are still waiting: take no new run until they are through.
      lastControlPlaneOk = false;
      return;
    });
    if (!lastControlPlaneOk) return;
    const response = await api("/api/v1/runners/heartbeat", { method: "POST", token });
    if (!response.ok) {
      console.error(`heartbeat failed: HTTP ${response.status}`);
      return;
    }
    const body = (await response.json()) as { assignment?: RunAssignment | null };
    const assignment = body.assignment;
    if (!assignment?.runId) return;
    busy = true;
    activeRunId = assignment.runId;
    runAssignment(assignment, token)
      .catch((error) => console.error(error))
      .finally(() => {
        busy = false;
        activeRunId = null;
      });
  } catch (error) {
    if (error instanceof FatalRunnerError) throw error;
    console.error(`claim failed: ${describe(error)}`);
  } finally {
    claiming = false;
  }
}

async function heartbeatOnce(): Promise<void> {
  if (busy) await leaseOnce(activeRunId);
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
    const mode = assertPublishMode();
    if (mode === "gh") {
      console.warn(
        "MDT_PUBLISH_MODE=gh: candidates are published with the gh and git credentials of this user",
      );
    }
    const repoRoot = process.env.MDT_REPO_ROOT ?? process.cwd();
    const held: string[] = [];
    const swept = await sweepStaleWorkspaces(repoRoot, undefined, undefined, (path, reason) =>
      held.push(`${path} (${reason})`),
    ).catch(() => [] as string[]);
    if (swept.length > 0) console.log(`removed ${swept.length} stale run workspace(s)`);
    if (held.length > 0) {
      console.warn(
        `kept ${held.length} stale run workspace(s) that hold unpublished work: ${held.join("; ")}`,
      );
    }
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
