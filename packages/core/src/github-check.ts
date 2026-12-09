import type { Storage } from "@mydevtodos/storage";
import { canLeaveVerify, gateCheckName, getReviewerVerdict } from "./gates.js";
import { getPullRequest } from "./github.js";
import {
  createCheckRun,
  createInstallationAccessToken,
  getGateCheckRunId,
  readGitHubAppConfigFromEnv,
  saveGateCheckRunId,
  updateCheckRun,
} from "./github-app.js";
export type GateCheckConclusion = "success" | "failure" | "pending";
export function gateSummary(conclusion: GateCheckConclusion, detail?: string | null): string {
  const note = detail?.trim();
  if (conclusion === "success") {
    return "CI success and independent reviewer verdict recorded on this commit.";
  }
  if (conclusion === "failure") {
    return note || "A required CI check or the independent reviewer verdict failed on this commit.";
  }
  return note || "Waiting for CI success and the independent reviewer verdict.";
}
/** One sentence on why the gate is where it is; shown on the check and the card. */
export function gateDetail(storage: Storage, workItemId: string): string | undefined {
  const pr = getPullRequest(storage, workItemId);
  if (!pr) return undefined;
  if (pr.headSha) {
    const verdict = getReviewerVerdict(storage, workItemId, pr.headSha);
    if (verdict && !verdict.current) {
      return "The reviewer verdict on this commit judged older criteria. A new review is queued or waiting.";
    }
    if (verdict?.verdict === "fail") return "Independent reviewer verdict: FAIL.";
  }
  const gate = canLeaveVerify(storage, workItemId);
  if (gate.allowed) return "The gate is open: the item may enter Review.";
  return `Missing on this commit: ${gate.missing.join(", ")}.`;
}
/**
 * Publishes the `mydevtodos/gates` check for one commit. With a storage and a work
 * item the check run created for that commit is updated in place, so repeated syncs
 * do not stack duplicate checks on the pull request.
 */
export async function publishGateCheck(params: {
  owner: string;
  repo: string;
  headSha: string;
  conclusion: GateCheckConclusion;
  storage?: Storage;
  workItemId?: string;
  detail?: string | null;
}): Promise<void> {
  const config = readGitHubAppConfigFromEnv();
  if (!config) {
    return;
  }
  const { token } = await createInstallationAccessToken(config);
  const body = {
    name: gateCheckName(),
    headSha: params.headSha,
    status: params.conclusion === "pending" ? ("in_progress" as const) : ("completed" as const),
    conclusion:
      params.conclusion === "pending"
        ? undefined
        : (params.conclusion as "success" | "failure" | "neutral"),
    title: "myDevToDos verify gate",
    summary: gateSummary(params.conclusion, params.detail),
  };
  const existingId =
    params.storage && params.workItemId
      ? getGateCheckRunId(params.storage, params.workItemId, params.headSha)
      : null;
  if (existingId !== null) {
    const updated = await updateCheckRun({
      ...body,
      owner: params.owner,
      repo: params.repo,
      token,
      id: existingId,
    });
    if (updated) return;
  }
  const created = await createCheckRun({ ...body, owner: params.owner, repo: params.repo, token });
  if (params.storage && params.workItemId) {
    saveGateCheckRunId(params.storage, params.workItemId, params.headSha, created.id);
  }
}
