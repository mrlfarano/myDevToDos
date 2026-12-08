import type { Storage } from "@mydevtodos/storage";
import { recordVerdict } from "./gates.js";
import { getPullRequest } from "./github.js";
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
