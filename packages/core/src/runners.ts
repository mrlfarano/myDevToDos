import { createHash, randomUUID } from "node:crypto";
import { appendEvent, type Storage } from "@mydevtodos/storage";

export function hashRunnerToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export type RunnerRow = {
  id: string;
  name: string;
  runnerRole: string;
  revoked: boolean;
  lastSeenAt: string | null;
};

export function registerRunner(
  storage: Storage,
  name: string,
  token: string,
  runnerRole = "implementer",
): RunnerRow {
  const id = randomUUID();
  const tokenHash = hashRunnerToken(token);
  const now = new Date().toISOString();
  storage.db
    .prepare(
      `INSERT INTO runners (id, name, token_hash, revoked, last_seen_at, runner_role)
       VALUES (?, ?, ?, 0, ?, ?)`,
    )
    .run(id, name, tokenHash, now, runnerRole);
  return { id, name, runnerRole, revoked: false, lastSeenAt: now };
}

export function authenticateRunner(storage: Storage, token: string): RunnerRow | null {
  const tokenHash = hashRunnerToken(token);
  const row = storage.db
    .prepare(
      `SELECT id, name, revoked, last_seen_at, runner_role FROM runners WHERE token_hash = ?`,
    )
    .get(tokenHash) as
    | {
        id: string;
        name: string;
        revoked: number;
        last_seen_at: string | null;
        runner_role: string;
      }
    | undefined;
  if (!row || row.revoked === 1) return null;
  return {
    id: row.id,
    name: row.name,
    runnerRole: row.runner_role ?? "implementer",
    revoked: false,
    lastSeenAt: row.last_seen_at,
  };
}

export function touchRunner(storage: Storage, runnerId: string): void {
  storage.db
    .prepare(`UPDATE runners SET last_seen_at = ? WHERE id = ?`)
    .run(new Date().toISOString(), runnerId);
}

/** The commit a reviewer run must judge: the head of the item's draft pull request. */
export type RunCandidate = {
  headSha: string;
  pullRequestNumber: number | null;
  pullRequestUrl: string | null;
  branch: string | null;
  base: string | null;
};

export type RunAssignment = {
  runId: string;
  workItemId: string;
  stageKey: string;
  role: string | null;
  host: string;
  hostId: string;
  title: string;
  body: string;
  candidate: RunCandidate | null;
};

/** A runner that missed this many milliseconds of heartbeats is treated as gone. */
export const DEFAULT_RUNNER_LEASE_MS = 90_000;

export const MIN_RUNNER_LEASE_MS = 10_000;

export function resolveRunnerLeaseMs(): number {
  const raw = process.env.MDT_RUNNER_LEASE_MS?.trim();
  if (!raw) return DEFAULT_RUNNER_LEASE_MS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return DEFAULT_RUNNER_LEASE_MS;
  // Below the floor a runner would be declared lost between two heartbeats.
  return Math.max(MIN_RUNNER_LEASE_MS, parsed);
}

/** The registry time of a runner that has not heartbeated for `leaseMs`. */
export function leaseCutoff(leaseMs: number, now: number = Date.now()): string {
  return new Date(now - leaseMs).toISOString();
}

/**
 * Fails runs still marked `running` whose runner stopped heartbeating (lease plus
 * heartbeat, T1.5). A run whose runner died would otherwise block its item forever.
 */
export function expireLostRuns(
  storage: Storage,
  leaseMs: number = DEFAULT_RUNNER_LEASE_MS,
  now: number = Date.now(),
): string[] {
  const stale = storage.db
    .prepare(
      `SELECT r.id, r.work_item_id FROM runs r
       JOIN runners ru ON ru.id = r.runner_id
       WHERE r.status = 'running' AND ru.last_seen_at < ?`,
    )
    .all(leaseCutoff(leaseMs, now)) as { id: string; work_item_id: string }[];
  const markLost = storage.db.prepare(
    `UPDATE runs SET status = 'failed', blocked_reason = 'runner_lost', updated_at = ?
     WHERE id = ? AND status = 'running'`,
  );
  const timestamp = new Date(now).toISOString();
  for (const row of stale) {
    markLost.run(timestamp, row.id);
    appendEvent(storage, row.work_item_id, "run.lost", {
      runId: row.id,
      reason: "runner_lost",
      leaseMs,
    });
  }
  return stale.map((row) => row.id);
}

/**
 * Hands out the oldest queued run that fits the runner's role. A reviewer run is
 * only handed out once the item has a candidate commit to review.
 */
export function claimNextRun(storage: Storage, runnerId: string): RunAssignment | null {
  const runner = storage.db.prepare(`SELECT runner_role FROM runners WHERE id = ?`).get(runnerId) as
    | { runner_role: string }
    | undefined;
  const runnerRole = runner?.runner_role ?? "implementer";
  const row = storage.db
    .prepare(
      `SELECT r.id, r.work_item_id, r.stage_key, r.role, w.host, w.host_id, w.title, w.body,
              p.head_sha, p.number, p.url, p.branch, p.base
       FROM runs r
       JOIN work_items w ON w.id = r.work_item_id
       LEFT JOIN pull_requests p ON p.work_item_id = r.work_item_id
       WHERE r.status = 'queued' AND r.runner_id IS NULL
         AND (
           (? = 'reviewer' AND r.role = 'reviewer' AND p.head_sha IS NOT NULL)
           OR (? = 'implementer' AND (r.role IS NULL OR r.role = 'implementer'))
         )
       ORDER BY r.created_at ASC LIMIT 1`,
    )
    .get(runnerRole, runnerRole) as
    | {
        id: string;
        work_item_id: string;
        stage_key: string;
        role: string | null;
        host: string;
        host_id: string;
        title: string;
        body: string;
        head_sha: string | null;
        number: number | null;
        url: string | null;
        branch: string | null;
        base: string | null;
      }
    | undefined;
  if (!row) return null;
  const now = new Date().toISOString();
  const result = storage.db
    .prepare(
      `UPDATE runs SET status = 'running', runner_id = ?, updated_at = ?
       WHERE id = ? AND status = 'queued' AND runner_id IS NULL`,
    )
    .run(runnerId, now, row.id);
  if (result.changes === 0) return null;
  return {
    runId: row.id,
    workItemId: row.work_item_id,
    stageKey: row.stage_key,
    role: row.role,
    host: row.host,
    hostId: row.host_id,
    title: row.title,
    body: row.body,
    candidate:
      row.head_sha === null
        ? null
        : {
            headSha: row.head_sha,
            pullRequestNumber: row.number,
            pullRequestUrl: row.url,
            branch: row.branch,
            base: row.base,
          },
  };
}

export type CompleteRunPayload = {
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
};

export function completeRun(storage: Storage, runId: string, payload: CompleteRunPayload): void {
  const now = new Date().toISOString();
  storage.db
    .prepare(
      `UPDATE runs SET status = ?, session_id = COALESCE(?, session_id),
        total_cost_usd = COALESCE(?, total_cost_usd), head_sha = COALESCE(?, head_sha),
        branch = COALESCE(?, branch), workspace_path = COALESCE(?, workspace_path), updated_at = ?
       WHERE id = ?`,
    )
    .run(
      payload.status,
      payload.sessionId ?? null,
      payload.totalCostUsd ?? null,
      payload.headSha ?? null,
      payload.branch ?? null,
      payload.workspacePath ?? null,
      now,
      runId,
    );
}
