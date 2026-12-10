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
  getPullRequestHead,
  githubActionsSuites,
  listCommitCheckRuns,
  listCommitCheckSuites,
  type PullRequestHead,
  pullRequestNumberOf,
  readGitHubAppConfigFromEnv,
  servedRepositoryScope,
  TOKEN_PERMISSIONS,
} from "./github-app.js";
import { gateDetail, publishGateCheck } from "./github-check.js";
import { newRunId } from "./ids.js";
import { roleForStage } from "./pipeline.js";
import { getActivePipeline } from "./pipeline-state.js";
import { redactSecrets } from "./redact-secrets.js";
import { getRunByStageEntry, getWorkItem } from "./store.js";

async function githubToken(): Promise<string | null> {
  const app = readGitHubAppConfigFromEnv();
  if (app) {
    const { token } = await createInstallationAccessToken(app, {
      permissions: TOKEN_PERMISSIONS.controlPlane,
      ...servedRepositoryScope(),
    });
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
  if (getReviewerVerdict(storage, workItemId, pr.headSha)?.verdict === "fail") {
    return "failure";
  }
  if (evaluateCiChecks(getCiChecksForHead(storage, workItemId, pr.headSha)) === "failure") {
    return "failure";
  }
  return "pending";
}
function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
/**
 * The stored candidate cannot be confirmed as an open pull request of this repository.
 * CI evidence is withheld for that head and the reason is in the ledger, once per head.
 */
function candidateUnavailable(
  storage: Storage,
  workItemId: string,
  headSha: string,
  reason: string,
): void {
  const cached = storage.db
    .prepare(`SELECT status FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = ?`)
    .get(workItemId, headSha) as { status: string } | undefined;
  recordCiStatus(storage, workItemId, headSha, "failure");
  if (cached?.status !== "failure") syncFailure(storage, workItemId, headSha, new Error(reason));
}
function syncFailure(storage: Storage, workItemId: string, headSha: string, error: unknown): void {
  // A failed read must never block the caller (the verdict is already stored). It also
  // never leaves a success that nobody can vouch for: a cached success becomes
  // "unknown" until a read confirms it again. The next sync retries.
  storage.db
    .prepare(
      `UPDATE gate_ci_cache SET status = 'unknown', updated_at = ? WHERE work_item_id = ? AND head_sha = ? AND status = 'success'`,
    )
    .run(new Date().toISOString(), workItemId, headSha);
  recordSyncFailure(storage, workItemId, headSha, error);
}

/** The event of a failed read, for one item; the caller has handled the cache. */
function recordSyncFailure(
  storage: Storage,
  workItemId: string,
  headSha: string | null,
  error: unknown,
): void {
  appendEvent(storage, workItemId, "ci.sync_failed", {
    headSha,
    message: redactSecrets(error instanceof Error ? error.message : String(error)).slice(0, 500),
  });
}
/**
 * Brings the stored pull request head in line with GitHub and, when the head moved,
 * sends an item that was already in Review back to Verify and queues a review of the
 * new commit (T1.15 acc #3). Returns true when the stored head changed.
 */
export function reconcilePullRequestHead(
  storage: Storage,
  workItemId: string,
  stored: { headSha: string | null; number: number | null },
  current: PullRequestHead,
): boolean {
  if (!current.headSha || current.headSha === stored.headSha) return false;
  storage.db.exec("BEGIN IMMEDIATE");
  let moved = false;
  try {
    const again = getPullRequest(storage, workItemId);
    // Another pass may have recorded the same or a newer head in the meantime.
    if (again && again.headSha === stored.headSha) {
      const now = new Date().toISOString();
      storage.db
        .prepare(
          `UPDATE pull_requests SET head_sha = ?, branch = COALESCE(?, branch), base = COALESCE(?, base), updated_at = ?
           WHERE work_item_id = ?`,
        )
        .run(current.headSha, current.headRef, current.baseRef, now, workItemId);
      recordCiStatus(storage, workItemId, current.headSha, "pending");
      appendEvent(storage, workItemId, "pull_request.head_changed", {
        from: stored.headSha,
        to: current.headSha,
        pullRequestNumber: current.number,
        by: "github_sync",
      });
      const item = getWorkItem(storage, workItemId);
      if (item?.stageKey?.toLowerCase() === "review") {
        storage.db
          .prepare(`UPDATE work_items SET stage_key = 'verify', updated_at = ? WHERE id = ?`)
          .run(now, workItemId);
        appendEvent(storage, workItemId, "work_item.stage_entered", {
          stageKey: "verify",
          previousStage: "review",
          bodySha256: item.bodySha256,
          reason: "pull_request_head_changed",
        });
      }
      queueReviewerRun(storage, workItemId, current.headSha);
      moved = true;
    }
    storage.db.exec("COMMIT");
  } catch (error) {
    storage.db.exec("ROLLBACK");
    throw error;
  }
  return moved;
}
/**
 * Queues a reviewer run for one commit when the Verify stage has an agent role and the
 * item is still authorized. One run per item and commit; repeats are ignored.
 */
export function queueReviewerRun(
  storage: Storage,
  workItemId: string,
  headSha: string,
): string | null {
  const pipeline = getActivePipeline(storage);
  if (!pipeline) return null;
  const role = roleForStage(pipeline, "verify");
  if (!role) return null;
  const item = getWorkItem(storage, workItemId);
  if (!item || item.delegateBodySha256 === null || item.authorizationStale) return null;
  const stageEntryKey = `${workItemId}:verify:${headSha}`;
  if (getRunByStageEntry(storage, stageEntryKey)) return null;
  const runId = newRunId();
  const timestamp = new Date().toISOString();
  storage.db
    .prepare(
      `INSERT INTO runs (id, work_item_id, stage_key, stage_entry_key, role, status, runner_id, blocked_reason, created_at, updated_at)
       VALUES (?, ?, 'verify', ?, ?, 'queued', NULL, NULL, ?, ?)`,
    )
    .run(runId, workItemId, stageEntryKey, role, timestamp, timestamp);
  appendEvent(storage, workItemId, "run.queued", {
    runId,
    stageKey: "verify",
    stageEntryKey,
    role,
    reason: "pull_request_head_changed",
    headSha,
  });
  return runId;
}
/**
 * Re-reads CI for one item from GitHub: the current pull request head, the check
 * suites and every check run of that head, then refreshes the gate check. Only the
 * head GitHub reports now is evaluated and published.
 */
export async function syncCiForWorkItem(
  storage: Storage,
  workItemId: string,
  options: { token?: string | null } = {},
): Promise<void> {
  try {
    await readCiForWorkItem(storage, workItemId, options);
  } catch (error) {
    // A run result is stored before this runs, so a failed read must never turn into a
    // refused result: the cached CI status stays and the ledger says why nothing was read.
    const storedHead = getPullRequest(storage, workItemId)?.headSha;
    if (storedHead) syncFailure(storage, workItemId, storedHead, error);
  }
}
async function readCiForWorkItem(
  storage: Storage,
  workItemId: string,
  options: { token?: string | null } = {},
): Promise<void> {
  const owner = process.env.GITHUB_OWNER;
  const repo = process.env.GITHUB_REPO;
  const pr = getPullRequest(storage, workItemId);
  const storedHead = pr?.headSha;
  if (!owner || !repo || !pr || !storedHead) return;
  // CI evidence is read only for a candidate that is a pull request of this repository
  // and can be confirmed as open on GitHub. A link to another repository, a number
  // without a pull request, or a closed pull request gets no evidence at all. The
  // link and the number on the card must name the same pull request: evidence is
  // read for the one the card links to, not for a number stored beside it.
  const linked = pullRequestNumberOf(pr.url, owner, repo);
  if (linked === null || linked !== pr.number) {
    candidateUnavailable(
      storage,
      workItemId,
      storedHead,
      linked === null
        ? "pull request link is not a pull request of this repository"
        : `pull request link names #${linked} and the card says #${pr.number}: not one pull request`,
    );
    return;
  }
  let token: string | null | undefined;
  try {
    token = options.token !== undefined ? options.token : await githubToken();
  } catch (error) {
    // No token, no GitHub read: the stored CI status stays and the event says why.
    syncFailure(storage, workItemId, storedHead, `installation token: ${describe(error)}`);
    return;
  }
  if (!token) return;
  let headSha: string = storedHead;
  let current: PullRequestHead | null;
  try {
    current = await getPullRequestHead({ owner, repo, number: pr.number, token });
  } catch (error) {
    // Without GitHub's answer the stored head cannot be confirmed as the current one.
    syncFailure(storage, workItemId, storedHead, `pull request head: ${describe(error)}`);
    return;
  }
  if (!current) {
    candidateUnavailable(
      storage,
      workItemId,
      storedHead,
      `pull request #${pr.number} not found on GitHub`,
    );
    return;
  }
  if (current.state === "closed") {
    candidateUnavailable(storage, workItemId, storedHead, `pull request #${pr.number} is closed`);
    return;
  }
  if (current.headSha && reconcilePullRequestHead(storage, workItemId, pr, current)) {
    headSha = current.headSha;
  }
  let checks: Awaited<ReturnType<typeof listCommitCheckRuns>>;
  let suitesCompleted: boolean | undefined;
  let suitesFailed: boolean | undefined;
  try {
    checks = await listCommitCheckRuns({ owner, repo, ref: headSha, token });
    // The suites say whether GitHub Actions finished creating and running its jobs: a
    // job that has not started has no check run yet, so the runs alone cannot say that
    // CI is complete. CI is success only when every Actions suite is completed, whatever
    // unrelated checks are still pending (the gate's own check run is one), and a
    // completed Actions suite without success means a job failed that the required
    // names do not cover.
    if (evaluateCiChecks(checks) !== "failure") {
      const suites = await listCommitCheckSuites({ owner, repo, ref: headSha, token });
      const actions = githubActionsSuites(suites);
      suitesCompleted =
        actions.length > 0 && actions.every((suite) => suite.status === "completed");
      // A suite that finished without success is a failure already, whatever the
      // others are still doing.
      suitesFailed = actions.some(
        (suite) => suite.status === "completed" && suite.conclusion !== "success",
      );
    }
  } catch (error) {
    syncFailure(storage, workItemId, headSha, error);
    return;
  }
  // A head that moved again during the reads is handled by the next pass.
  if (getPullRequest(storage, workItemId)?.headSha !== headSha) return;
  refreshCiCacheFromChecks(storage, workItemId, headSha, checks, {
    suitesCompleted,
    suitesFailed,
  });
  await publishGateCheck({
    owner,
    repo,
    headSha,
    conclusion: gateConclusion(storage, workItemId),
    storage,
    workItemId,
    detail: gateDetail(storage, workItemId),
  }).catch(() => undefined);
}
/** Gate checks are published only for pull requests of the repository being served. */
export function pullRequestInRepo(pr: { url: string }, owner: string, repo: string): boolean {
  return pullRequestNumberOf(pr.url, owner, repo) !== null;
}
/** Items the gate still speaks about: waiting in Verify, or in Review where a new push sends them back. */
export function listGateWorkItemIds(storage: Storage): string[] {
  return (
    storage.db
      .prepare(
        `SELECT w.id FROM work_items w
         JOIN pull_requests p ON p.work_item_id = w.id
         WHERE lower(w.stage_key) IN ('verify', 'review') AND w.archived = 0`,
      )
      .all() as { id: string }[]
  ).map((row) => row.id);
}
/** @deprecated Renamed: Review items are reconciled too. Use `listGateWorkItemIds`. */
export const listVerifyWorkItemIds = listGateWorkItemIds;
/**
 * Re-reads CI for every item the gate is tracking. Until webhooks exist (T5.4) this is
 * what keeps the gate check current when CI concludes after the last run event.
 */
export async function resyncGateItems(
  storage: Storage,
  options: { token?: string | null } = {},
): Promise<number> {
  const owner = process.env.GITHUB_OWNER;
  const repo = process.env.GITHUB_REPO;
  if (!owner || !repo) return 0;
  // Nothing can be read this pass. A success nobody can confirm now stops counting
  // until a read confirms it again, and every tracked item gets one event that says
  // why, whatever it had cached (two green heads are still one item with one problem).
  const unconfirmed = (reason: string): number => {
    const demote = storage.db.prepare(
      `UPDATE gate_ci_cache SET status = 'unknown', updated_at = ? WHERE work_item_id = ? AND status = 'success'`,
    );
    const now = new Date().toISOString();
    for (const workItemId of listGateWorkItemIds(storage)) {
      demote.run(now, workItemId);
      recordSyncFailure(storage, workItemId, null, reason);
    }
    return 0;
  };
  let token: string | null | undefined;
  try {
    token = options.token !== undefined ? options.token : await githubToken();
  } catch (error) {
    return unconfirmed(`installation token: ${describe(error)}`);
  }
  if (!token) return unconfirmed("no GitHub credential is configured on the control plane");
  let synced = 0;
  for (const workItemId of listGateWorkItemIds(storage)) {
    try {
      await syncCiForWorkItem(storage, workItemId, { token });
      synced += 1;
    } catch {
      // one failing item must not stop the others
    }
  }
  return synced;
}
/** @deprecated Renamed. Use `resyncGateItems`. */
export const resyncVerifyItems = resyncGateItems;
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
  await publishGateCheck({
    owner,
    repo,
    headSha: pr.headSha,
    conclusion: "success",
    storage,
    workItemId,
    detail: gateDetail(storage, workItemId),
  }).catch(() => undefined);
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
