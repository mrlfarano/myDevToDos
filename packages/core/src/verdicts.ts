import { appendEvent, type Storage } from "@mydevtodos/storage";
import { recordVerdict } from "./gates.js";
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
): VerdictSubmitResult {
  if (runner.runnerRole !== "reviewer") {
    return { ok: false, error: "reviewer_credential_required" };
  }
  const pr = getPullRequest(storage, workItemId);
  if (!pr?.headSha || pr.headSha !== commitSha) {
    return { ok: false, error: "commit_mismatch" };
  }
  recordVerdict(storage, workItemId, commitSha, "reviewer", verdict, runner.id, details);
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
): VerdictOutcome | null {
  if (!input) return null;
  const commitSha = typeof input.commitSha === "string" ? input.commitSha : "";
  // The binding to the pull request head is checked below; this only filters junk.
  const wellFormed =
    (input.verdict === "pass" || input.verdict === "fail") &&
    commitSha.length >= 7 &&
    commitSha.length <= 64;
  if (runner.runnerRole !== "reviewer") {
    appendEvent(storage, workItemId, "verdict.refused", {
      reason: "reviewer_credential_required",
      commitSha,
    });
    return { accepted: false, reason: "reviewer_credential_required" };
  }
  if (!wellFormed) {
    appendEvent(storage, workItemId, "verdict.refused", {
      reason: "invalid_verdict",
      commitSha,
    });
    return { accepted: false, reason: "invalid_verdict" };
  }
  const result = submitVerdict(
    storage,
    runner,
    workItemId,
    commitSha,
    input.verdict,
    normalizeVerdictDetails(input.details),
  );
  if (!result.ok) {
    appendEvent(storage, workItemId, "verdict.refused", { reason: result.error, commitSha });
    return { accepted: false, reason: result.error };
  }
  return { accepted: true, verdict: input.verdict, commitSha };
}
