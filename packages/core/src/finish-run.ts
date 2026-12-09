import type { Storage } from "@mydevtodos/storage";
import { appendEvent } from "@mydevtodos/storage";
import { recordCiStatus } from "./gates.js";
import { getPullRequest, upsertPullRequest } from "./github.js";
import { sha256 } from "./ids.js";
import { redactEventPayload } from "./redact-secrets.js";
import { type CompleteRunPayload, completeRun } from "./runners.js";
import { appendRunEvent, recordRunSegments } from "./runs.js";
export type FinishOutcome =
  | { ok: true; duplicate: boolean }
  | {
      ok: false;
      error: "run_not_found" | "run_already_finished" | "invalid_payload" | "run_lease_expired";
      status: string | null;
    };
/** What the transaction decided about the result; passed to `finishRun`'s callback. */
export type FinishResult = {
  /** The stored status of the run; for a refused result it is not reported. */
  status: string;
  /** True when this delivery repeated an accepted payload and changed nothing. */
  duplicate: boolean;
};
function storeRunEvents(storage: Storage, runId: string, payload: CompleteRunPayload): void {
  if (!payload.events) return;
  for (const event of payload.events) {
    appendRunEvent(storage, runId, event.eventType, redactEventPayload(event.payload));
  }
  if (typeof payload.eventsDropped === "number" && payload.eventsDropped > 0) {
    // The transcript on record is shorter than the run's: said here, not discovered later.
    appendRunEvent(storage, runId, "run.events_dropped", {
      dropped: payload.eventsDropped,
      kept: payload.events.length,
    });
  }
  recordRunSegments(storage, runId, payload.events, payload.sessionId ?? null);
}
/**
 * Stores a run result exactly once, in one transaction (T1.5).
 *
 * - The first result for a running run wins and is bound to a digest of its payload.
 * - The same payload delivered again (a retry that reached the server before the
 *   runner saw the answer) is answered as a duplicate and changes nothing.
 * - A different or late result, after the run was marked lost or already finished,
 *   is refused; its events are kept once as evidence and it never changes the state.
 *
 * `inTransaction` runs inside the same transaction once the run's state is decided:
 * for an accepted result, and for a duplicate, so state that belongs to the result
 * (a reviewer's verdict) is committed with it or repaired on redelivery. It is not
 * called for a refused result. When it throws, the whole result is rolled back.
 */
export function finishRun(
  storage: Storage,
  runId: string,
  workItemId: string,
  payload: CompleteRunPayload,
  inTransaction?: (result: FinishResult) => void,
): FinishOutcome {
  // The status is checked at runtime, not only by the TypeScript type: a result with
  // another status would be stored as the run's terminal state.
  const status = payload?.status;
  if (status !== "succeeded" && status !== "failed" && status !== "blocked") {
    return { ok: false, error: "invalid_payload", status: null };
  }
  const fingerprint = sha256(JSON.stringify(payload ?? null));
  const REJECTED_PREFIX = "rejected:";
  storage.db.exec("BEGIN IMMEDIATE");
  let outcome: FinishOutcome;
  try {
    const run = storage.db
      .prepare(
        `SELECT status, result_sha256, blocked_reason, work_item_id, lease_expires_at FROM runs WHERE id = ?`,
      )
      .get(runId) as
      | {
          status: string;
          result_sha256: string | null;
          blocked_reason: string | null;
          work_item_id: string;
          lease_expires_at: string | null;
        }
      | undefined;
    if (!run || run.work_item_id !== workItemId) {
      outcome = { ok: false, error: "run_not_found", status: null };
    } else if (run.status !== "running") {
      if (run.result_sha256 === fingerprint) {
        inTransaction?.({ status: run.status, duplicate: true });
        outcome = { ok: true, duplicate: true };
      } else {
        // A late or conflicting result is refused. Its events are kept once as evidence
        // (when no result was ever stored, as for a run marked lost), never applied.
        if (!run.result_sha256) {
          storeRunEvents(storage, runId, payload);
          appendEvent(storage, workItemId, "run.result_rejected", {
            runId,
            status: run.status,
            blockedReason: run.blocked_reason ?? null,
          });
          storage.db
            .prepare(`UPDATE runs SET result_sha256 = ? WHERE id = ?`)
            .run(`${REJECTED_PREFIX}${fingerprint}`, runId);
        }
        outcome = { ok: false, error: "run_already_finished", status: run.status };
      }
    } else if (run.lease_expires_at !== null && run.lease_expires_at < new Date().toISOString()) {
      // The run's lease ran out before this result arrived. The run is lost like the
      // sweeper would mark it, now; the result is kept as evidence and never applied.
      storeRunEvents(storage, runId, payload);
      const now = new Date().toISOString();
      storage.db
        .prepare(
          `UPDATE runs SET status = 'failed', blocked_reason = 'lease_expired', updated_at = ? WHERE id = ?`,
        )
        .run(now, runId);
      appendEvent(storage, workItemId, "run.lost", { runId, reason: "lease_expired", late: true });
      storage.db
        .prepare(`UPDATE runs SET result_sha256 = ? WHERE id = ?`)
        .run(`${REJECTED_PREFIX}${fingerprint}`, runId);
      outcome = { ok: false, error: "run_lease_expired", status: "failed" };
    } else {
      storeRunEvents(storage, runId, payload);
      if (payload.pullRequest) {
        const existing = getPullRequest(storage, workItemId);
        if (existing?.headSha && existing.headSha !== payload.pullRequest.headSha) {
          recordCiStatus(storage, workItemId, payload.pullRequest.headSha, "pending");
        }
        upsertPullRequest(storage, {
          workItemId,
          number: payload.pullRequest.number,
          url: payload.pullRequest.url,
          headSha: payload.pullRequest.headSha,
          branch: payload.pullRequest.branch,
          base: payload.pullRequest.base ?? null,
        });
        appendEvent(storage, workItemId, "pull_request.linked", {
          url: payload.pullRequest.url,
          headSha: payload.pullRequest.headSha,
        });
      }
      completeRun(storage, runId, payload, fingerprint);
      inTransaction?.({ status: payload.status, duplicate: false });
      outcome = { ok: true, duplicate: false };
    }
    storage.db.exec("COMMIT");
  } catch (error) {
    storage.db.exec("ROLLBACK");
    throw error;
  }
  return outcome;
}
