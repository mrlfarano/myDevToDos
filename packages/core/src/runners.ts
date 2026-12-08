import { createHash, randomUUID } from "node:crypto";
import type { Storage } from "@mydevtodos/storage";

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

export type RunAssignment = {
  runId: string;
  workItemId: string;
  stageKey: string;
  role: string | null;
  host: string;
  hostId: string;
  title: string;
  body: string;
};

export function claimNextRun(storage: Storage, runnerId: string): RunAssignment | null {
  const runner = storage.db.prepare(`SELECT runner_role FROM runners WHERE id = ?`).get(runnerId) as
    | { runner_role: string }
    | undefined;
  const runnerRole = runner?.runner_role ?? "implementer";
  const row = storage.db
    .prepare(
      `SELECT r.id, r.work_item_id, r.stage_key, r.role, w.host, w.host_id, w.title, w.body
       FROM runs r
       JOIN work_items w ON w.id = r.work_item_id
       WHERE r.status = 'queued' AND r.runner_id IS NULL
         AND (
           (? = 'reviewer' AND r.role = 'reviewer')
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
  pullRequest?: { url: string; number: number; headSha: string; branch: string };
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
