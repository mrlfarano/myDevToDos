import { appendEvent, type Storage } from "@mydevtodos/storage";
import { getAuthorizationState, recordVerdict } from "./gates.js";
import { getPullRequest } from "./github.js";
import { redactSecrets } from "./redact-secrets.js";
import type { RunnerRow } from "./runners.js";
export type VerdictSubmitResult = { ok: true } | { ok: false; error: string };
export function submitVerdict(
  storage: Storage,
  runner: RunnerRow,
  workItemId: string,
  commitSha: string,
  verdict: "pass" | "fail",
  details?: string,
  /** The reviewer run the verdict was delivered for; the gate counts only those. */
  runId: string | null = null,
): VerdictSubmitResult {
  if (runner.runnerRole !== "reviewer") {
    return { ok: false, error: "reviewer_credential_required" };
  }
  const pr = getPullRequest(storage, workItemId);
  if (!pr?.headSha || pr.headSha !== commitSha) {
    return { ok: false, error: "commit_mismatch" };
  }
  // recordVerdict binds the verdict to the criteria authorized at this moment.
  recordVerdict(
    storage,
    workItemId,
    commitSha,
    "reviewer",
    verdict,
    runner.id,
    normalizeVerdictDetails(details),
    undefined,
    runId,
  );
  return { ok: true };
}
/** Verdict text is shown on the card and stored in the ledger; strip secrets and cap it. */
export const VERDICT_DETAILS_LIMIT = 4000;
export function normalizeVerdictDetails(details: string | undefined): string | undefined {
  if (typeof details !== "string" || details.trim().length === 0) return undefined;
  const text = redactSecrets(details);
  return text.length > VERDICT_DETAILS_LIMIT
    ? `${text.slice(0, VERDICT_DETAILS_LIMIT - 1)}…`
    : text;
}
export type VerdictInput = {
  verdict: "pass" | "fail";
  commitSha: string;
  details?: string;
  /** The criteria digest the reviewer run was assigned; a verdict for older criteria is refused. */
  criteriaSha256?: string;
};
/** What the control plane knows about the run a verdict arrives with. */
export type VerdictContext = {
  /** The status the runner reported for its own run; a failed run cannot pass anything. */
  runStatus?: "succeeded" | "failed";
  /** The commit the reviewer run was handed out for. */
  candidateSha?: string | null;
  /** The reviewer run the result belongs to. */
  runId?: string | null;
};
export type VerdictOutcome =
  | { accepted: true; verdict: "pass" | "fail"; commitSha: string }
  | { accepted: false; reason: string };
/**
 * Records a reviewer's verdict sent with a run result. Every refusal is an event on
 * the work item, so a forged or misbound verdict leaves a trace and never passes the gate.
 */
export function recordReviewerVerdict(
  storage: Storage,
  runner: RunnerRow,
  workItemId: string,
  input: VerdictInput | undefined,
  context: VerdictContext = {},
): VerdictOutcome | null {
  if (!input) return null;
  const commitSha = typeof input.commitSha === "string" ? input.commitSha : "";
  // The binding to the pull request head and to the assigned commit is checked below;
  // this only filters junk before it reaches the ledger.
  const wellFormed =
    (input.verdict === "pass" || input.verdict === "fail") &&
    commitSha.length >= 7 &&
    commitSha.length <= 64;
  const refuse = (reason: string): VerdictOutcome => {
    appendEvent(storage, workItemId, "verdict.refused", { reason, commitSha });
    return { accepted: false, reason };
  };
  if (runner.runnerRole !== "reviewer") return refuse("reviewer_credential_required");
  if (!wellFormed) return refuse("invalid_verdict");
  if (context.candidateSha && context.candidateSha !== commitSha) {
    return refuse("candidate_mismatch");
  }
  if (context.runStatus && context.runStatus !== "succeeded") {
    return refuse("verdict_requires_successful_run");
  }
  // A verdict is evidence for the criteria the run was assigned. When the issue changed
  // after the assignment, the authorization on the item is stale or its digest differs,
  // and the verdict cannot stand for the item as it is now.
  const authorization = getAuthorizationState(storage, workItemId);
  if (
    authorization.criteriaSha256 === null ||
    authorization.stale ||
    (input.criteriaSha256 && input.criteriaSha256 !== authorization.criteriaSha256)
  ) {
    return refuse("criteria_changed");
  }
  const result = submitVerdict(
    storage,
    runner,
    workItemId,
    commitSha,
    input.verdict,
    input.details,
    context.runId ?? null,
  );
  if (!result.ok) return refuse(result.error);
  return { accepted: true, verdict: input.verdict, commitSha };
}
