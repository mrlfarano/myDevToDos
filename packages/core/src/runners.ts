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
/** A registration the registry refuses; `code` is returned to the runner as the error. */
export class RunnerRegistrationError extends Error {
  constructor(readonly code: "role_mismatch" | "runner_revoked") {
    super(code);
    this.name = "RunnerRegistrationError";
  }
}
const RUNNER_COLUMNS = "id, name, revoked, last_seen_at, runner_role";
type RunnerRecord = {
  id: string;
  name: string;
  revoked: number;
  last_seen_at: string | null;
  runner_role: string;
};
function toRow(record: RunnerRecord): RunnerRow {
  return {
    id: record.id,
    name: record.name,
    runnerRole: record.runner_role ?? "implementer",
    revoked: record.revoked === 1,
    lastSeenAt: record.last_seen_at,
  };
}
/**
 * Registers a runner or resumes the one that already holds this token or name.
 *
 * - Same token, same role: the runner restarted and resumes (a restart must not be
 *   locked out by its own earlier registration).
 * - Same token, other role, or the token was revoked: refused.
 * - Same name and role, new token: the runner re-registers with a fresh token.
 */
export function registerRunner(
  storage: Storage,
  name: string,
  token: string,
  runnerRole = "implementer",
): RunnerRow {
  const tokenHash = hashRunnerToken(token);
  const now = new Date().toISOString();
  const byToken = storage.db
    .prepare(`SELECT ${RUNNER_COLUMNS} FROM runners WHERE token_hash = ?`)
    .get(tokenHash) as RunnerRecord | undefined;
  if (byToken) {
    if (byToken.runner_role !== runnerRole) throw new RunnerRegistrationError("role_mismatch");
    if (byToken.revoked === 1) throw new RunnerRegistrationError("runner_revoked");
    storage.db.prepare(`UPDATE runners SET last_seen_at = ? WHERE id = ?`).run(now, byToken.id);
    return { ...toRow(byToken), lastSeenAt: now };
  }
  const byName = storage.db
    .prepare(
      `SELECT ${RUNNER_COLUMNS} FROM runners WHERE name = ? AND runner_role = ?
       ORDER BY last_seen_at DESC LIMIT 1`,
    )
    .get(name, runnerRole) as RunnerRecord | undefined;
  const id = byName?.id ?? randomUUID();
  if (byName) {
    storage.db
      .prepare(`UPDATE runners SET token_hash = ?, revoked = 0, last_seen_at = ? WHERE id = ?`)
      .run(tokenHash, now, id);
  } else {
    storage.db
      .prepare(
        `INSERT INTO runners (id, name, token_hash, revoked, last_seen_at, runner_role)
         VALUES (?, ?, ?, 0, ?, ?)`,
      )
      .run(id, name, tokenHash, now, runnerRole);
  }
  return { id, name, runnerRole, revoked: false, lastSeenAt: now };
}
export function authenticateRunner(storage: Storage, token: string): RunnerRow | null {
  const tokenHash = hashRunnerToken(token);
  const row = storage.db
    .prepare(`SELECT ${RUNNER_COLUMNS} FROM runners WHERE token_hash = ?`)
    .get(tokenHash) as RunnerRecord | undefined;
  if (!row || row.revoked === 1) return null;
  return toRow(row);
}
export function getRunner(storage: Storage, runnerId: string): RunnerRow | null {
  const row = storage.db
    .prepare(`SELECT ${RUNNER_COLUMNS} FROM runners WHERE id = ?`)
    .get(runnerId) as RunnerRecord | undefined;
  return row ? toRow(row) : null;
}
export type RunnerListItem = RunnerRow & { activeRuns: number };
export function listRunners(storage: Storage): RunnerListItem[] {
  const rows = storage.db
    .prepare(
      `SELECT r.id, r.name, r.revoked, r.last_seen_at, r.runner_role,
              (SELECT COUNT(*) FROM runs x WHERE x.runner_id = r.id AND x.status = 'running') AS active_runs
       FROM runners r ORDER BY r.name ASC`,
    )
    .all() as (RunnerRecord & { active_runs: number })[];
  return rows.map((row) => ({ ...toRow(row), activeRuns: row.active_runs }));
}
/** Revokes a runner: its token stops working and its running runs fail with a trace. */
export function revokeRunner(
  storage: Storage,
  runnerId: string,
): { revoked: boolean; failedRuns: string[] } | null {
  const runner = getRunner(storage, runnerId);
  if (!runner) return null;
  const now = new Date().toISOString();
  storage.db.prepare(`UPDATE runners SET revoked = 1 WHERE id = ?`).run(runnerId);
  const running = storage.db
    .prepare(`SELECT id, work_item_id FROM runs WHERE runner_id = ? AND status = 'running'`)
    .all(runnerId) as { id: string; work_item_id: string }[];
  for (const run of running) {
    storage.db
      .prepare(
        `UPDATE runs SET status = 'failed', blocked_reason = 'runner_revoked', updated_at = ?
         WHERE id = ? AND status = 'running'`,
      )
      .run(now, run.id);
    appendEvent(storage, run.work_item_id, "run.revoked", { runId: run.id, runnerId });
  }
  return { revoked: true, failedRuns: running.map((run) => run.id) };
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
  /** The criteria the maintainer authorized; a verdict is bound to it. */
  criteriaSha256: string;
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
/** When a running run's own lease ends, given the lease length in force. */
export function leaseDeadline(leaseMs: number, now: number = Date.now()): string {
  return new Date(now + leaseMs).toISOString();
}
/**
 * Fails runs still marked `running` that can no longer finish (lease plus heartbeat,
 * T1.5). A run whose runner died would otherwise block its item forever. Each run
 * carries its own lease, renewed by its runner while it works; a run that has none
 * (claimed before leases existed) falls back to the liveness of its runner.
 */
export function expireLostRuns(
  storage: Storage,
  leaseMs: number = DEFAULT_RUNNER_LEASE_MS,
  now: number = Date.now(),
): string[] {
  const stale = storage.db
    .prepare(
      `SELECT r.id, r.work_item_id,
              CASE WHEN ru.revoked = 1 THEN 'runner_lost'
                   WHEN r.lease_expires_at IS NOT NULL THEN 'lease_expired'
                   ELSE 'runner_lost' END AS reason
       FROM runs r
       LEFT JOIN runners ru ON ru.id = r.runner_id
       WHERE r.status = 'running' AND (
         ru.revoked = 1
         OR (r.lease_expires_at IS NOT NULL AND r.lease_expires_at < ?)
         OR (r.lease_expires_at IS NULL AND (ru.last_seen_at IS NULL OR ru.last_seen_at < ?))
       )`,
    )
    .all(new Date(now).toISOString(), leaseCutoff(leaseMs, now)) as {
    id: string;
    work_item_id: string;
    reason: string;
  }[];
  const timestamp = new Date(now).toISOString();
  const markLost = storage.db.prepare(
    `UPDATE runs SET status = 'failed', blocked_reason = ?, updated_at = ?
     WHERE id = ? AND status = 'running'`,
  );
  for (const row of stale) {
    markLost.run(row.reason, timestamp, row.id);
    appendEvent(storage, row.work_item_id, "run.lost", {
      runId: row.id,
      reason: row.reason,
      leaseMs,
    });
  }
  return stale.map((row) => row.id);
}
/**
 * Extends the lease of a running run for its runner. Only the runner that holds the
 * run can renew it, and only while the run is still running.
 */
export function renewRunLease(
  storage: Storage,
  runId: string,
  runnerId: string,
  leaseMs: number = DEFAULT_RUNNER_LEASE_MS,
  now: number = Date.now(),
): boolean {
  const result = storage.db
    .prepare(
      `UPDATE runs SET lease_expires_at = ?
       WHERE id = ? AND runner_id = ? AND status = 'running'`,
    )
    .run(leaseDeadline(leaseMs, now), runId, runnerId);
  return result.changes === 1;
}
/** Why a queued run may no longer be handed out; `null` when it may. */
export type ClaimBlockReason =
  | "item_archived"
  | "item_left_stage"
  | "authorization_revoked"
  | "authorization_stale";
type ClaimableItem = {
  /** The stage the work item is in now. */
  stage_key: string | null;
  delegate_body_sha256: string | null;
  authorization_stale: number;
  archived: number;
};
/**
 * Authorization is checked when a run is queued and again when it is claimed: the
 * maintainer may have removed the label or edited the issue while the run waited.
 */
export function claimBlockReason(item: ClaimableItem, runStage: string): ClaimBlockReason | null {
  if (item.archived === 1) return "item_archived";
  if (item.stage_key === null || item.stage_key.toLowerCase() !== runStage.toLowerCase()) {
    return "item_left_stage";
  }
  if (item.delegate_body_sha256 === null) return "authorization_revoked";
  if (item.authorization_stale === 1) return "authorization_stale";
  return null;
}
function failAtClaim(storage: Storage, run: RunAssignment, reason: ClaimBlockReason): void {
  const now = new Date().toISOString();
  const result = storage.db
    .prepare(
      `UPDATE runs SET status = 'failed', blocked_reason = ?, updated_at = ?
       WHERE id = ? AND status = 'queued'`,
    )
    .run(reason, now, run.runId);
  if (result.changes === 1) {
    appendEvent(storage, run.workItemId, "run.blocked_at_claim", {
      runId: run.runId,
      stageKey: run.stageKey,
      reason,
    });
  }
}
export type ClaimOptions = {
  /** Restricts the claim to this work item; nothing else is handed out or failed. */
  workItemId?: string;
  /** The lease a claimed run starts with. */
  leaseMs?: number;
};
/**
 * Hands out the oldest queued run that fits the runner's role. A reviewer run is
 * only handed out once the item has a candidate commit to review. A run whose item
 * lost its authorization or left its stage while waiting is failed, not handed out.
 * A claimed run starts with its own lease, which the runner renews while it works.
 */
export function claimNextRun(
  storage: Storage,
  runnerId: string,
  options: ClaimOptions = {},
): RunAssignment | null {
  const runner = getRunner(storage, runnerId);
  const runnerRole = runner?.runnerRole ?? "implementer";
  const rows = storage.db
    .prepare(
      `SELECT r.id, r.work_item_id, r.stage_key AS run_stage_key, r.role, w.stage_key,
              w.host, w.host_id, w.title, w.body,
              w.delegate_body_sha256, w.authorization_stale, w.archived,
              p.head_sha, p.number, p.url, p.branch, p.base
       FROM runs r
       JOIN work_items w ON w.id = r.work_item_id
       LEFT JOIN pull_requests p ON p.work_item_id = r.work_item_id
       WHERE r.status = 'queued' AND r.runner_id IS NULL
         ${options.workItemId ? "AND r.work_item_id = ?" : ""}
         AND (
           (? = 'reviewer' AND r.role = 'reviewer' AND p.head_sha IS NOT NULL)
           OR (? = 'implementer' AND (r.role IS NULL OR r.role = 'implementer'))
         )
       ORDER BY r.created_at ASC LIMIT 50`,
    )
    .all(
      ...(options.workItemId ? [options.workItemId] : []),
      runnerRole,
      runnerRole,
    ) as (ClaimableItem & {
    id: string;
    work_item_id: string;
    /** The stage the run was queued for; `stage_key` in this row type is the item's stage now. */
    run_stage_key: string | null;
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
  })[];
  const now = new Date();
  const leaseMs = options.leaseMs ?? DEFAULT_RUNNER_LEASE_MS;
  for (const row of rows) {
    const assignment: RunAssignment = {
      runId: row.id,
      workItemId: row.work_item_id,
      stageKey: row.run_stage_key ?? "",
      role: row.role,
      host: row.host,
      hostId: row.host_id,
      title: row.title,
      body: row.body,
      criteriaSha256: row.delegate_body_sha256 ?? "",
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
    // `run_stage_key` is where the item was when the run was queued. The item's
    // `stage_key` is where it is now, and a run for a stage the item left is failed.
    const blocked = claimBlockReason(row, row.run_stage_key ?? "");
    if (blocked) {
      failAtClaim(storage, assignment, blocked);
      continue;
    }
    const result = storage.db
      .prepare(
        `UPDATE runs SET status = 'running', runner_id = ?, head_sha = ?, lease_expires_at = ?,
          criteria_sha256 = ?, updated_at = ?
         WHERE id = ? AND status = 'queued' AND runner_id IS NULL`,
      )
      .run(
        runnerId,
        assignment.candidate?.headSha ?? null,
        leaseDeadline(leaseMs, now.getTime()),
        // The assignment is evidence: the criteria digest the runner was given.
        row.delegate_body_sha256 ?? null,
        now.toISOString(),
        row.id,
      );
    if (result.changes === 1) return assignment;
  }
  return null;
}
export type CompleteRunPayload = {
  status: "succeeded" | "failed";
  /** Why a run failed, in one word-shaped reason; shown on the board. */
  blockedReason?: string | null;
  sessionId?: string | null;
  totalCostUsd?: number | null;
  headSha?: string | null;
  branch?: string | null;
  workspacePath?: string | null;
  events?: { eventType: string; payload: unknown }[];
  /** How many of the run's oldest events the runner left out to fit the result size limit. */
  eventsDropped?: number;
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
    /** The criteria digest the assignment named; a verdict for other criteria is refused. */
    criteriaSha256?: string;
  };
};
export function completeRun(
  storage: Storage,
  runId: string,
  payload: CompleteRunPayload,
  resultSha256: string | null = null,
): void {
  const now = new Date().toISOString();
  storage.db
    .prepare(
      `UPDATE runs SET status = ?, session_id = COALESCE(?, session_id),
        total_cost_usd = COALESCE(?, total_cost_usd),
        head_sha = CASE WHEN role = 'reviewer' THEN head_sha ELSE COALESCE(?, head_sha) END,
        branch = COALESCE(?, branch), workspace_path = COALESCE(?, workspace_path),
        blocked_reason = COALESCE(?, blocked_reason), result_sha256 = COALESCE(?, result_sha256),
        updated_at = ?
       WHERE id = ?`,
    )
    .run(
      payload.status,
      payload.sessionId ?? null,
      payload.totalCostUsd ?? null,
      payload.headSha ?? null,
      payload.branch ?? null,
      payload.workspacePath ?? null,
      payload.blockedReason ?? null,
      resultSha256,
      now,
      runId,
    );
}
