import type { Storage } from "@mydevtodos/storage";

export function appendRunEvent(
  storage: Storage,
  runId: string,
  eventType: string,
  payload: unknown,
): number {
  const row = storage.db
    .prepare(`SELECT COALESCE(MAX(seq), 0) AS maxSeq FROM run_events WHERE run_id = ?`)
    .get(runId) as { maxSeq: number };
  const seq = row.maxSeq + 1;
  storage.db
    .prepare(
      `INSERT INTO run_events (run_id, seq, event_type, payload, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(runId, seq, eventType, JSON.stringify(payload), new Date().toISOString());
  return seq;
}

export function listRunEvents(storage: Storage, runId: string) {
  const rows = storage.db
    .prepare(
      `SELECT seq, event_type, payload, created_at FROM run_events WHERE run_id = ? ORDER BY seq ASC`,
    )
    .all(runId) as { seq: number; event_type: string; payload: string; created_at: string }[];
  return rows.map((row) => ({
    seq: row.seq,
    eventType: row.event_type,
    payload: JSON.parse(row.payload) as unknown,
    createdAt: row.created_at,
  }));
}

export function updateRunAfterExecution(
  storage: Storage,
  runId: string,
  fields: {
    status: string;
    headSha?: string | null;
    branch?: string | null;
    sessionId?: string | null;
    totalCostUsd?: number | null;
    workspacePath?: string | null;
  },
): void {
  const now = new Date().toISOString();
  storage.db
    .prepare(
      `UPDATE runs SET status = ?, head_sha = COALESCE(?, head_sha), branch = COALESCE(?, branch),
        session_id = COALESCE(?, session_id), total_cost_usd = COALESCE(?, total_cost_usd),
        workspace_path = COALESCE(?, workspace_path), updated_at = ?
       WHERE id = ?`,
    )
    .run(
      fields.status,
      fields.headSha ?? null,
      fields.branch ?? null,
      fields.sessionId ?? null,
      fields.totalCostUsd ?? null,
      fields.workspacePath ?? null,
      now,
      runId,
    );
}

export function recordRunSegments(
  storage: Storage,
  runId: string,
  events: { eventType: string; payload: unknown }[],
  sessionId: string | null,
): void {
  let segmentIndex = 0;
  let lastRaw = 0;
  for (const event of events) {
    if (event.eventType !== "cost") continue;
    const payload = event.payload as { rawTotalUsd?: number; sessionId?: string };
    if (typeof payload.rawTotalUsd !== "number") continue;
    const charged = Math.max(0, payload.rawTotalUsd - lastRaw);
    lastRaw = payload.rawTotalUsd;
    storage.db
      .prepare(
        `INSERT INTO run_segments (run_id, segment_index, session_id, raw_total_cost_usd, charged_cost_usd)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(run_id, segment_index) DO UPDATE SET
           session_id = excluded.session_id,
           raw_total_cost_usd = excluded.raw_total_cost_usd,
           charged_cost_usd = excluded.charged_cost_usd`,
      )
      .run(runId, segmentIndex, payload.sessionId ?? sessionId, payload.rawTotalUsd, charged);
    segmentIndex += 1;
  }
}

export function getRunContext(storage: Storage, runId: string) {
  const run = storage.db.prepare(`SELECT * FROM runs WHERE id = ?`).get(runId) as
    | Record<string, unknown>
    | undefined;
  if (!run) return null;
  const item = storage.db
    .prepare(`SELECT * FROM work_items WHERE id = ?`)
    .get(run.work_item_id as string) as Record<string, unknown> | undefined;
  return { run, item };
}
