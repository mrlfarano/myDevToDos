import type { Storage } from "@mydevtodos/storage";
import { appendEvent } from "@mydevtodos/storage";
import { sha256 } from "./ids.js";
import { stageKeyFromLabel } from "./labels.js";

const GATE_CHECK_NAME = "mydevtodos/gates";
const REQUIRED_CI = ["ci", "verify"];
export type GateAttemptResult =
  | { allowed: true }
  | { allowed: false; reason: string; missing: string[] };
export function tryEnterStage(
  storage: Storage,
  workItemId: string,
  targetStageKey: string,
  options: GateCheckOptions = {},
): GateAttemptResult {
  if (targetStageKey.toLowerCase() === "review") {
    return canLeaveVerify(storage, workItemId, options);
  }
  return { allowed: true };
}
export function applyStageLabels(labels: string[], targetStageKey: string): string[] {
  const withoutStages = labels.filter((label) => stageKeyFromLabel(label) === null);
  return [...withoutStages, `stage:${targetStageKey}`];
}
/** Whether an agent may still act for this item on the maintainer's authorization. */
export type AuthorizationState = {
  /** The criteria the maintainer authorized, as a digest of the issue body at that time. */
  criteriaSha256: string | null;
  stale: boolean;
  valid: boolean;
};
export function getAuthorizationState(storage: Storage, workItemId: string): AuthorizationState {
  const row = storage.db
    .prepare(`SELECT delegate_body_sha256, authorization_stale FROM work_items WHERE id = ?`)
    .get(workItemId) as
    | { delegate_body_sha256: string | null; authorization_stale: number }
    | undefined;
  if (!row) return { criteriaSha256: null, stale: false, valid: false };
  return authorizationStateOf(row);
}
export function authorizationStateOf(item: {
  delegate_body_sha256: string | null;
  authorization_stale: number;
}): AuthorizationState {
  const stale = item.authorization_stale === 1;
  const criteriaSha256 = item.delegate_body_sha256 ?? null;
  return { criteriaSha256, stale, valid: criteriaSha256 !== null && !stale };
}
export type GateCheckOptions = {
  /**
   * The authorization to judge, when it is not the stored one: a move to Review that
   * arrives in the same issue update as an edited body or a removed authorization label
   * is judged on what that update says, not on the state before it.
   */
  authorization?: AuthorizationState;
};
export function canLeaveVerify(
  storage: Storage,
  workItemId: string,
  options: GateCheckOptions = {},
): GateAttemptResult {
  const pr = storage.db
    .prepare(`SELECT head_sha FROM pull_requests WHERE work_item_id = ?`)
    .get(workItemId) as { head_sha: string | null } | undefined;
  const headSha = pr?.head_sha;
  const missing: string[] = [];
  if (!headSha) missing.push("head_commit");
  const verdict = headSha ? getReviewerVerdict(storage, workItemId, headSha) : null;
  if (verdict?.verdict !== "pass" || !verdict.current) {
    missing.push("independent_verdict");
  }
  const authorization = options.authorization ?? getAuthorizationState(storage, workItemId);
  if (!authorization.valid) missing.push("authorization");
  const ci = storage.db
    .prepare(`SELECT status FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = ?`)
    .get(workItemId, headSha ?? "") as { status: string } | undefined;
  if (ci?.status !== "success") missing.push("ci_success");
  if (missing.length > 0) {
    return { allowed: false, reason: "gate_blocked", missing };
  }
  return { allowed: true };
}
/**
 * Records a verdict. By default it is bound to the criteria the maintainer authorized
 * at this moment; a verdict bound to other criteria never opens the gate.
 */
export function recordVerdict(
  storage: Storage,
  workItemId: string,
  commitSha: string,
  role: string,
  verdict: "pass" | "fail",
  submittedBy: string,
  details?: string,
  criteriaSha256: string | null = getAuthorizationState(storage, workItemId).criteriaSha256,
  runId: string | null = null,
): void {
  const id = sha256(`${workItemId}:${commitSha}:${role}:${submittedBy}`);
  storage.db
    .prepare(
      `INSERT INTO verdicts (id, work_item_id, commit_sha, role, verdict, details, submitted_by, created_at, criteria_sha256, run_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(work_item_id, commit_sha, role) DO UPDATE SET
         verdict = excluded.verdict, details = excluded.details, submitted_by = excluded.submitted_by,
         criteria_sha256 = excluded.criteria_sha256, run_id = excluded.run_id`,
    )
    .run(
      id,
      workItemId,
      commitSha,
      role,
      verdict,
      details ?? null,
      submittedBy,
      new Date().toISOString(),
      criteriaSha256,
      runId,
    );
  appendEvent(storage, workItemId, "verdict.recorded", {
    commitSha,
    role,
    verdict,
    criteriaSha256,
    runId,
  });
}
export function recordCiStatus(
  storage: Storage,
  workItemId: string,
  headSha: string,
  status: "success" | "pending" | "failure",
): void {
  storage.db
    .prepare(
      `INSERT INTO gate_ci_cache (work_item_id, head_sha, status, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(work_item_id, head_sha) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`,
    )
    .run(workItemId, headSha, status, new Date().toISOString());
}
export type ReviewerVerdict = {
  verdict: "pass" | "fail";
  details: string | null;
  submittedBy: string;
  createdAt: string;
  /** The criteria this verdict judged. */
  criteriaSha256: string | null;
  /** False once the item's criteria changed after this verdict, or its authorization ended. */
  current: boolean;
  /** The successful reviewer run this verdict came from. */
  runId: string;
};
/** The reviewer verdict bound to one commit of a work item, newest wins per commit and role. */
export function getReviewerVerdict(
  storage: Storage,
  workItemId: string,
  headSha: string,
): ReviewerVerdict | null {
  // A verdict counts only when the reviewer run it came from succeeded: a run that is
  // still working, failed or was lost proves nothing, whatever a verdict row says.
  const row = storage.db
    .prepare(
      `SELECT v.verdict, v.details, v.submitted_by, v.created_at, v.criteria_sha256, v.run_id
       FROM verdicts v
       JOIN runs r ON r.id = v.run_id
       WHERE v.work_item_id = ? AND v.commit_sha = ? AND v.role = 'reviewer'
         AND r.status = 'succeeded'`,
    )
    .get(workItemId, headSha) as
    | {
        verdict: string;
        details: string | null;
        submitted_by: string;
        created_at: string;
        criteria_sha256: string | null;
        run_id: string | null;
      }
    | undefined;
  if (!row || (row.verdict !== "pass" && row.verdict !== "fail")) return null;
  const authorization = getAuthorizationState(storage, workItemId);
  const current =
    authorization.valid &&
    row.criteria_sha256 !== null &&
    row.criteria_sha256 === authorization.criteriaSha256;
  return {
    verdict: row.verdict,
    details: row.details,
    submittedBy: row.submitted_by,
    createdAt: row.created_at,
    criteriaSha256: row.criteria_sha256,
    current,
    runId: row.run_id ?? "",
  };
}
export function gateCheckName(): string {
  return GATE_CHECK_NAME;
}
export function requiredCiContexts(): string[] {
  return [...REQUIRED_CI];
}
