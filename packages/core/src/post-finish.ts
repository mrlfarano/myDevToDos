import { appendEvent, type Storage } from "@mydevtodos/storage";
import { canLeaveVerify, getReviewerVerdict, recordCiStatus } from "./gates.js";
import {
  evaluateCiChecks,
  getCiChecksForHead,
  getPullRequest,
  refreshCiCacheFromChecks,
} from "./github.js";
import {
  createInstallationAccessToken,
  listCommitCheckRuns,
  readGitHubAppConfigFromEnv,
} from "./github-app.js";
import { publishGateCheck } from "./github-check.js";
import { redactSecrets } from "./redact-secrets.js";

async function githubToken(): Promise<string | null> {
  const app = readGitHubAppConfigFromEnv();
  if (app) {
    const { token } = await createInstallationAccessToken(app);
    return token;
  }
  const pat = process.env.GITHUB_TOKEN;
  return pat && pat.length > 0 ? pat : null;
}

/**
 * What the `mydevtodos/gates` check says about the current head: success when the gate
 * would open, failure when evidence on this head already failed, pending while it is missing.
 */
export function gateConclusion(
  storage: Storage,
  workItemId: string,
): "success" | "failure" | "pending" {
  if (canLeaveVerify(storage, workItemId).allowed) return "success";
  const pr = getPullRequest(storage, workItemId);
  if (!pr?.headSha) return "pending";
  if (getReviewerVerdict(storage, workItemId, pr.headSha)?.verdict === "fail") return "failure";
  if (evaluateCiChecks(getCiChecksForHead(storage, workItemId, pr.headSha)) === "failure") {
    return "failure";
  }
  return "pending";
}

export async function syncCiForWorkItem(storage: Storage, workItemId: string): Promise<void> {
  const owner = process.env.GITHUB_OWNER;
  const repo = process.env.GITHUB_REPO;
  const pr = getPullRequest(storage, workItemId);
  if (!owner || !repo || !pr?.headSha) return;
  const token = await githubToken();
  if (!token) return;
  let checks: Awaited<ReturnType<typeof listCommitCheckRuns>>;
  try {
    checks = await listCommitCheckRuns({ owner, repo, ref: pr.headSha, token });
  } catch (error) {
    // A failed read must neither block the caller (the verdict is already stored)
    // nor replace the cached CI status. The next sync or run completion retries.
    appendEvent(storage, workItemId, "ci.sync_failed", {
      headSha: pr.headSha,
      message: redactSecrets(error instanceof Error ? error.message : String(error)).slice(0, 500),
    });
    return;
  }
  refreshCiCacheFromChecks(storage, workItemId, pr.headSha, checks);
  if (!pullRequestInRepo(pr, owner, repo)) return;
  await publishGateCheck({
    owner,
    repo,
    headSha: pr.headSha,
    conclusion: gateConclusion(storage, workItemId),
  }).catch(() => undefined);
}

/** Gate checks are published only for pull requests of the repository being served. */
export function pullRequestInRepo(pr: { url: string }, owner: string, repo: string): boolean {
  const host = process.env.GITHUB_HOST ?? "github.com";
  return pr.url.replace(/^https:\/\//, "").startsWith(`${host}/${owner}/${repo}/pull/`);
}

export function listVerifyWorkItemIds(storage: Storage): string[] {
  return (
    storage.db
      .prepare(
        `SELECT w.id FROM work_items w
         JOIN pull_requests p ON p.work_item_id = w.id
         WHERE lower(w.stage_key) = 'verify'`,
      )
      .all() as { id: string }[]
  ).map((row) => row.id);
}

/**
 * Re-reads CI for every item waiting in Verify. Until webhooks exist (T5.4) this is
 * what keeps the gate check current when CI concludes after the last run event.
 */
export async function resyncVerifyItems(storage: Storage): Promise<number> {
  const owner = process.env.GITHUB_OWNER;
  const repo = process.env.GITHUB_REPO;
  if (!owner || !repo) return 0;
  const token = await githubToken();
  if (!token) return 0;
  let synced = 0;
  for (const workItemId of listVerifyWorkItemIds(storage)) {
    try {
      await syncCiForWorkItem(storage, workItemId);
      synced += 1;
    } catch {
      // one failing item must not stop the others
    }
  }
  return synced;
}

export async function publishGateIfReviewEntered(
  storage: Storage,
  workItemId: string,
  previousStage: string | null,
  newStage: string | null,
): Promise<void> {
  if (newStage?.toLowerCase() !== "review" || previousStage?.toLowerCase() === "review") return;
  const owner = process.env.GITHUB_OWNER;
  const repo = process.env.GITHUB_REPO;
  const pr = getPullRequest(storage, workItemId);
  if (!owner || !repo || !pr?.headSha) return;
  if (!pullRequestInRepo(pr, owner, repo)) return;
  const gate = canLeaveVerify(storage, workItemId);
  if (!gate.allowed) return;
  await publishGateCheck({ owner, repo, headSha: pr.headSha, conclusion: "success" }).catch(
    () => undefined,
  );
}

export async function invalidateCiOnHeadChange(
  storage: Storage,
  workItemId: string,
  newHeadSha: string,
): Promise<void> {
  const pr = getPullRequest(storage, workItemId);
  if (pr?.headSha && pr.headSha !== newHeadSha) {
    recordCiStatus(storage, workItemId, newHeadSha, "pending");
  }
}
