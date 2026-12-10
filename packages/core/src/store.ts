import type { PipelineV0 } from "@mydevtodos/pipeline";
import type { Storage } from "@mydevtodos/storage";
import { appendEvent } from "@mydevtodos/storage";
import { authorizationStateOf, tryEnterStage } from "./gates.js";
import { criteriaDigest, newRunId, workItemId } from "./ids.js";
import { currentStageKeyFromLabels, labelsIncludeAuthorization } from "./labels.js";
import { findStageByKey } from "./pipeline.js";

export type WorkItemRow = {
  id: string;
  host: string;
  hostId: string;
  title: string;
  body: string;
  bodySha256: string;
  stageKey: string | null;
  delegateBodySha256: string | null;
  authorizationStale: boolean;
  archived: boolean;
  updatedAt: string;
};

export type RunRow = {
  id: string;
  workItemId: string;
  stageKey: string;
  stageEntryKey: string;
  role: string | null;
  status: string;
  runnerId: string | null;
  blockedReason: string | null;
  createdAt: string;
  updatedAt: string;
};

export type IssueSnapshot = {
  host: string;
  hostId: string;
  title: string;
  body: string;
  labels: string[];
  observedAt: string;
};

export type DispatchResult =
  | { action: "none"; reason?: string }
  | { action: "run_created"; runId: string }
  | { action: "blocked"; reason: string }
  | { action: "gate_blocked"; reason: string; missing: string[] }
  | { action: "review_entered"; workItemId: string; previousStage: string | null }
  | { action: "already_dispatched"; runId: string };

function nowIso(): string {
  return new Date().toISOString();
}

function mapWorkItem(row: Record<string, unknown>): WorkItemRow {
  return {
    id: row.id as string,
    host: row.host as string,
    hostId: row.host_id as string,
    title: row.title as string,
    body: row.body as string,
    bodySha256: row.body_sha256 as string,
    stageKey: (row.stage_key as string | null) ?? null,
    delegateBodySha256: (row.delegate_body_sha256 as string | null) ?? null,
    authorizationStale: (row.authorization_stale as number) === 1,
    archived: (row.archived as number) === 1,
    updatedAt: row.updated_at as string,
  };
}

function mapRun(row: Record<string, string | null>): RunRow {
  return {
    id: row.id as string,
    workItemId: row.work_item_id as string,
    stageKey: row.stage_key as string,
    stageEntryKey: row.stage_entry_key as string,
    role: row.role as string | null,
    status: row.status as string,
    runnerId: row.runner_id,
    blockedReason: row.blocked_reason,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export function getWorkItem(storage: Storage, id: string): WorkItemRow | null {
  const row = storage.db
    .prepare(
      `SELECT id, host, host_id, title, body, body_sha256, stage_key,
              delegate_body_sha256, authorization_stale, archived, updated_at
       FROM work_items WHERE id = ?`,
    )
    .get(id) as Record<string, unknown> | undefined;
  return row ? mapWorkItem(row) : null;
}

export function listWorkItems(storage: Storage): WorkItemRow[] {
  const rows = storage.db
    .prepare(
      `SELECT id, host, host_id, title, body, body_sha256, stage_key,
              delegate_body_sha256, authorization_stale, archived, updated_at
       FROM work_items WHERE archived = 0 ORDER BY updated_at DESC`,
    )
    .all() as Record<string, unknown>[];
  return rows.map(mapWorkItem);
}

/**
 * Hides an item from the board and from dispatch. Used for smoke-test cards; the ledger
 * keeps every event (T1.2) and later snapshots of the issue do not bring it back.
 */
export function archiveWorkItem(storage: Storage, id: string): boolean {
  if (!getWorkItem(storage, id)) return false;
  storage.db
    .prepare(`UPDATE work_items SET archived = 1, updated_at = ? WHERE id = ?`)
    .run(nowIso(), id);
  appendEvent(storage, id, "work_item.archived", { archivedAt: nowIso() });
  return true;
}

export function getRunByStageEntry(storage: Storage, stageEntryKey: string): RunRow | null {
  const row = storage.db
    .prepare(
      `SELECT id, work_item_id, stage_key, stage_entry_key, role, status, runner_id,
              blocked_reason, created_at, updated_at
       FROM runs WHERE stage_entry_key = ?`,
    )
    .get(stageEntryKey) as Record<string, string | null> | undefined;
  return row ? mapRun(row) : null;
}

export function listRuns(storage: Storage): RunRow[] {
  const rows = storage.db
    .prepare(
      `SELECT r.id, r.work_item_id, r.stage_key, r.stage_entry_key, r.role, r.status, r.runner_id,
              r.blocked_reason, r.created_at, r.updated_at
       FROM runs r JOIN work_items w ON w.id = r.work_item_id
       WHERE w.archived = 0 ORDER BY r.created_at DESC`,
    )
    .all() as Record<string, string | null>[];
  return rows.map(mapRun);
}

function upsertWorkItem(
  storage: Storage,
  snapshot: IssueSnapshot,
): {
  row: WorkItemRow;
  stageChanged: boolean;
  previousStage: string | null;
  gateBlockedReview: string[] | null;
  enteredReview: boolean;
} {
  const id = workItemId(snapshot.host, snapshot.hostId);
  // The title is part of what the agent is asked for, so it is part of the digest.
  const bodySha = criteriaDigest(snapshot.title, snapshot.body);
  let stageKey = currentStageKeyFromLabels(snapshot.labels);
  const existing = getWorkItem(storage, id);
  if (existing?.archived) {
    // Archived items (smoke cards) stay as they are: no stage change, no dispatch.
    return {
      row: existing,
      stageChanged: false,
      previousStage: existing.stageKey,
      gateBlockedReview: null,
      enteredReview: false,
    };
  }
  const previousStage = existing?.stageKey ?? null;

  // What the incoming snapshot authorizes. The gate for Review judges this state, not
  // the stored one: an edit or a removed label that arrives with the stage change must
  // not enter Review on yesterday's authorization.
  let delegateBodySha = existing?.delegateBodySha256 ?? null;
  let authorizationStale = false;
  if (!labelsIncludeAuthorization(snapshot.labels)) {
    delegateBodySha = null;
  } else if (delegateBodySha === null) {
    delegateBodySha = bodySha;
  } else if (delegateBodySha !== bodySha) {
    authorizationStale = true;
  }
  const incomingAuthorization = authorizationStateOf({
    delegate_body_sha256: delegateBodySha,
    authorization_stale: authorizationStale ? 1 : 0,
  });

  let gateBlockedReview: string[] | null = null;
  if (stageKey && stageKey.toLowerCase() === "review" && previousStage !== stageKey) {
    const gate = tryEnterStage(storage, id, stageKey, { authorization: incomingAuthorization });
    if (!gate.allowed) {
      gateBlockedReview = gate.missing;
      stageKey = previousStage;
      appendEvent(storage, id, "gate.blocked", {
        targetStage: "review",
        missing: gate.missing,
        reason: gate.reason,
      });
    }
  }
  const stageChanged = previousStage !== stageKey;

  const updatedAt = nowIso();
  storage.db
    .prepare(
      `INSERT INTO work_items (
        id, host, host_id, title, body, body_sha256, stage_key,
        delegate_body_sha256, authorization_stale, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        body = excluded.body,
        body_sha256 = excluded.body_sha256,
        stage_key = excluded.stage_key,
        delegate_body_sha256 = excluded.delegate_body_sha256,
        authorization_stale = excluded.authorization_stale,
        updated_at = excluded.updated_at`,
    )
    .run(
      id,
      snapshot.host,
      snapshot.hostId,
      snapshot.title,
      snapshot.body,
      bodySha,
      stageKey,
      delegateBodySha,
      authorizationStale ? 1 : 0,
      updatedAt,
    );

  appendEvent(storage, id, "work_item.synced", {
    title: snapshot.title,
    bodySha256: bodySha,
    labels: snapshot.labels,
    stageKey,
    previousStage,
    stageChanged,
    delegateBodySha256: delegateBodySha,
    authorizationStale,
    observedAt: snapshot.observedAt,
  });

  const row = getWorkItem(storage, id);
  if (!row) throw new Error("work item missing after upsert");
  const enteredReview =
    stageChanged &&
    row.stageKey?.toLowerCase() === "review" &&
    previousStage?.toLowerCase() !== "review";
  return { row, stageChanged, previousStage, gateBlockedReview, enteredReview };
}

export function ingestIssueSnapshot(
  storage: Storage,
  pipeline: PipelineV0 | null,
  snapshot: IssueSnapshot,
): DispatchResult {
  const { row, stageChanged, previousStage, gateBlockedReview, enteredReview } = upsertWorkItem(
    storage,
    snapshot,
  );
  if (gateBlockedReview) {
    return { action: "gate_blocked", reason: "gate_blocked", missing: gateBlockedReview };
  }
  if (row.archived) return { action: "none", reason: "archived" };
  if (enteredReview) {
    return { action: "review_entered", workItemId: row.id, previousStage };
  }
  if (!stageChanged || row.stageKey === null) {
    return { action: "none" };
  }

  const entered = appendEvent(storage, row.id, "work_item.stage_entered", {
    stageKey: row.stageKey,
    previousStage,
    bodySha256: row.bodySha256,
    observedAt: snapshot.observedAt,
  });
  const stageEntryKey = `${row.id}:entered:${entered.id}`;

  const existingRun = getRunByStageEntry(storage, stageEntryKey);
  if (existingRun) {
    return { action: "already_dispatched", runId: existingRun.id };
  }

  if (!pipeline) {
    return recordBlocked(storage, row, stageEntryKey, row.stageKey, null, "pipeline_not_loaded");
  }

  const stage = findStageByKey(pipeline, row.stageKey);
  if (!stage) {
    return recordBlocked(
      storage,
      row,
      stageEntryKey,
      row.stageKey,
      null,
      `unknown_stage:${row.stageKey}`,
    );
  }
  if (stage.kind === "manual") {
    return { action: "none", reason: "manual_stage" };
  }

  const role = stage.role ?? null;

  if (row.delegateBodySha256 === null) {
    return recordBlocked(
      storage,
      row,
      stageEntryKey,
      row.stageKey,
      role,
      "missing_authorization_label",
    );
  }
  if (row.authorizationStale) {
    return recordBlocked(
      storage,
      row,
      stageEntryKey,
      row.stageKey,
      role,
      "authorization_stale_after_edit",
    );
  }

  const runId = newRunId();
  const timestamp = nowIso();
  storage.db
    .prepare(
      `INSERT INTO runs (
        id, work_item_id, stage_key, stage_entry_key, role, status,
        runner_id, blocked_reason, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'queued', NULL, NULL, ?, ?)`,
    )
    .run(runId, row.id, row.stageKey, stageEntryKey, role, timestamp, timestamp);

  appendEvent(storage, row.id, "run.queued", {
    runId,
    stageKey: row.stageKey,
    stageEntryKey,
    role,
  });

  return { action: "run_created", runId };
}

function recordBlocked(
  storage: Storage,
  item: WorkItemRow,
  stageEntryKey: string,
  stageKey: string,
  role: string | null,
  reason: string,
): DispatchResult {
  const runId = newRunId();
  const timestamp = nowIso();
  storage.db
    .prepare(
      `INSERT INTO runs (
        id, work_item_id, stage_key, stage_entry_key, role, status,
        runner_id, blocked_reason, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'blocked', NULL, ?, ?, ?)`,
    )
    .run(runId, item.id, stageKey, stageEntryKey, role, reason, timestamp, timestamp);
  appendEvent(storage, item.id, "run.blocked", { runId, stageKey, stageEntryKey, reason });
  return { action: "blocked", reason };
}

/** Idempotent replay of the same snapshot must not create another stage entry. */
export function ingestIssueSnapshotIdempotent(
  storage: Storage,
  pipeline: PipelineV0 | null,
  snapshot: IssueSnapshot,
): DispatchResult {
  const first = ingestIssueSnapshot(storage, pipeline, snapshot);
  const second = ingestIssueSnapshot(storage, pipeline, snapshot);
  if (first.action === "run_created" && second.action === "none") {
    return first;
  }
  if (first.action === "run_created" && second.action === "already_dispatched") {
    return first;
  }
  return second;
}

export function countEvents(storage: Storage, streamId: string): number {
  const row = storage.db
    .prepare(`SELECT COUNT(*) AS count FROM event_ledger WHERE stream_id = ?`)
    .get(streamId) as { count: number };
  return row.count;
}
