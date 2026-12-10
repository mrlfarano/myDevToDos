import type { Storage } from "@mydevtodos/storage";
import { appendEvent } from "@mydevtodos/storage";
import { configuredRequiredCiChecks } from "./ci-config.js";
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
/** How old a successful CI read may be, in milliseconds (default 15 minutes). */
export function ciMaxAgeMs(): number {
  const raw = Number(process.env.MDT_CI_MAX_AGE_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : 15 * 60_000;
}
/** Whether a stored CI success is still current; see `canLeaveVerify`. */
export function ciEvidenceCurrent(updatedAt: string | null, now = Date.now()): boolean {
  const age = updatedAt ? now - Date.parse(updatedAt) : Number.POSITIVE_INFINITY;
  return Number.isFinite(age) && age >= 0 && age <= ciMaxAgeMs();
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
    .prepare(
      `SELECT status, updated_at, required_checks_json, evidence_version FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = ?`,
    )
    .get(workItemId, headSha ?? "") as
    | {
        status: string;
        updated_at: string | null;
        required_checks_json: string | null;
        evidence_version: number | null;
      }
    | undefined;
  // A success counts only while it is current: with a GitHub App the control plane
  // re-reads CI for every gate item on every pass, so a success nobody refreshed is
  // evidence of a read that stopped, not of the head as it is now. And it counts only
  // under the checks required now: a success earned before the list was set or
  // changed says nothing about the checks required since. And it counts only when
  // the status was earned under the rule that CI is complete when GitHub Actions says
  // so (evidence version 2): a success stored before that rule is no evidence.
  const required = configuredRequiredCiChecks();
  const underRequiredChecks =
    required !== null && ci?.required_checks_json === JSON.stringify(required);
  if (
    ci?.status !== "success" ||
    !underRequiredChecks ||
    ci.evidence_version !== CI_EVIDENCE_VERSION ||
    !ciEvidenceCurrent(ci.updated_at)
  ) {
    missing.push("ci_success");
  }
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
/** Whether a verdict was recorded for this commit of the item in this role. */
export function hasVerdict(
  storage: Storage,
  workItemId: string,
  commitSha: string,
  role: string,
): boolean {
  return (
    storage.db
      .prepare(
        `SELECT 1 FROM verdicts WHERE work_item_id = ? AND commit_sha = ? AND role = ? LIMIT 1`,
      )
      .get(workItemId, commitSha, role) !== undefined
  );
}
/** The rule a cached CI status was earned under; see the schema's last migration. */
export const CI_EVIDENCE_VERSION = 2;

export function recordCiStatus(
  storage: Storage,
  workItemId: string,
  headSha: string,
  status: "success" | "pending" | "failure" | "unknown",
  // The required checks this status was judged under: a success counts only while
  // the same names are required.
  requiredChecks: string[] | null = configuredRequiredCiChecks(),
): void {
  storage.db
    .prepare(
      `INSERT INTO gate_ci_cache (work_item_id, head_sha, status, required_checks_json, evidence_version, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(work_item_id, head_sha) DO UPDATE SET status = excluded.status, required_checks_json = excluded.required_checks_json, evidence_version = excluded.evidence_version, updated_at = excluded.updated_at`,
    )
    .run(
      workItemId,
      headSha,
      status,
      JSON.stringify(requiredChecks),
      CI_EVIDENCE_VERSION,
      new Date().toISOString(),
    );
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
  // A verdict counts only when the reviewer run it came from succeeded on exactly this
  // commit with exactly this criteria: a run that is still working, failed or was lost
  // proves nothing, and neither does a row that agrees with neither its run's assigned
  // head nor its assigned criteria (rows written before assignments were recorded
  // included).
  const row = storage.db
    .prepare(
      `SELECT v.verdict, v.details, v.submitted_by, v.created_at, v.criteria_sha256, v.run_id
       FROM verdicts v
       JOIN runs r ON r.id = v.run_id
       WHERE v.work_item_id = ? AND v.commit_sha = ? AND v.role = 'reviewer'
         AND r.status = 'succeeded'
         AND r.head_sha = v.commit_sha
         AND r.criteria_sha256 = v.criteria_sha256`,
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
