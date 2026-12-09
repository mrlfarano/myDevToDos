import type { Storage } from "@mydevtodos/storage";
import { recordCiStatus } from "./gates.js";

export type PullRequestRecord = {
  workItemId: string;
  number: number | null;
  url: string;
  headSha: string | null;
  branch: string | null;
  /** Target branch of the draft pull request; `main` unless the runner was told otherwise. */
  base: string | null;
};

export function upsertPullRequest(storage: Storage, record: PullRequestRecord): void {
  storage.db
    .prepare(
      `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, base, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(work_item_id) DO UPDATE SET
         number = excluded.number,
         url = excluded.url,
         head_sha = excluded.head_sha,
         branch = excluded.branch,
         base = excluded.base,
         updated_at = excluded.updated_at`,
    )
    .run(
      record.workItemId,
      record.number,
      record.url,
      record.headSha,
      record.branch,
      record.base ?? null,
      new Date().toISOString(),
    );
}

export function getPullRequest(storage: Storage, workItemId: string): PullRequestRecord | null {
  const row = storage.db
    .prepare(
      `SELECT work_item_id, number, url, head_sha, branch, base FROM pull_requests WHERE work_item_id = ?`,
    )
    .get(workItemId) as
    | {
        work_item_id: string;
        number: number | null;
        url: string;
        head_sha: string | null;
        branch: string | null;
        base: string | null;
      }
    | undefined;
  if (!row) return null;
  return {
    workItemId: row.work_item_id,
    number: row.number,
    url: row.url,
    headSha: row.head_sha,
    branch: row.branch,
    base: row.base,
  };
}

/** GitHub Actions matrix jobs appear as "verify (22)" — normalize before matching. */
/**
 * The check names the operator requires, exactly, from `MDT_REQUIRED_CI_CHECKS`
 * (comma-separated); `null` when none are configured, in which case CI is never a
 * success. With a list every named check must be present and successful, and a
 * matrix member or job that was never created keeps the result pending.
 */
export function configuredRequiredCiChecks(): string[] | null {
  const raw = process.env.MDT_REQUIRED_CI_CHECKS?.trim();
  if (!raw) return null;
  const names = raw
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
  return names.length > 0 ? names : null;
}
export function isRequiredCiCheckName(name: string): boolean {
  const configured = configuredRequiredCiChecks();
  if (configured) return configured.includes(name);
  // Without a list only the conventional names are looked at, to see whether one failed.
  const base = name.replace(/\s+\(\d+\)$/, "");
  return base === "ci" || base === "verify";
}

/** Conclusions that mean a required check ran and did not pass. */
const FAILED_CONCLUSIONS = new Set([
  "failure",
  "timed_out",
  "cancelled",
  "action_required",
  "startup_failure",
  "stale",
]);

/** What GitHub reported about the check suites of the commit, beyond the check runs. */
export type CiEvaluationOptions = {
  /** `false` while a GitHub Actions suite for this commit is still queued or running. */
  suitesCompleted?: boolean;
  /** `true` when a completed GitHub Actions suite concluded other than `success`. */
  suitesFailed?: boolean;
};
/**
 * CI counts only when every required check, named in `MDT_REQUIRED_CI_CHECKS`,
 * concluded `success` from GitHub Actions on this commit (T1.15). A failed, skipped
 * or neutral check is a failure: a matrix member that did not run proves nothing.
 * Without the names nothing is a success, and a suite that is not complete keeps the
 * result pending, so a member that has not been created yet cannot be mistaken for
 * an absent one.
 */
export function evaluateCiChecks(
  checks: { name: string; conclusion: string | null; app?: { slug?: string } | null }[],
  options: CiEvaluationOptions = {},
): "success" | "pending" | "failure" {
  const ci = checks.filter((check) => isRequiredCiCheckName(check.name));
  // What ran and did not pass is a failure, before anything pending is considered.
  // A job outside the required names (a container build, an image smoke) failed.
  if (options.suitesFailed) return "failure";
  if (ci.some((check) => check.conclusion === "skipped" || check.conclusion === "neutral")) {
    return "failure";
  }
  if (ci.some((check) => FAILED_CONCLUSIONS.has(check.conclusion ?? ""))) {
    return "failure";
  }
  if (ci.some((check) => check.conclusion === "success" && check.app?.slug !== "github-actions")) {
    return "failure";
  }
  // The required names are configuration (`MDT_REQUIRED_CI_CHECKS`). Until they are
  // set nothing is a success: a concluded suite proves no job that was never created.
  const required = configuredRequiredCiChecks();
  if (!required) return "pending";
  // An explicitly required check that is not there did not run.
  if (required.some((name) => !ci.some((check) => check.name === name))) return "pending";
  if (options.suitesCompleted === false) return "pending";
  if (ci.some((check) => check.conclusion !== "success")) return "pending";
  return "success";
}

export type CiCheckSnapshot = {
  name: string;
  conclusion: string | null;
  app?: { slug?: string } | null;
};

export function refreshCiCacheFromChecks(
  storage: Storage,
  workItemId: string,
  headSha: string,
  checks: CiCheckSnapshot[],
  options: CiEvaluationOptions = {},
): void {
  recordCiStatus(storage, workItemId, headSha, evaluateCiChecks(checks, options));
  storage.db
    .prepare(`UPDATE gate_ci_cache SET checks_json = ? WHERE work_item_id = ? AND head_sha = ?`)
    .run(JSON.stringify(checks), workItemId, headSha);
}

export function getCiChecksForHead(
  storage: Storage,
  workItemId: string,
  headSha: string,
): CiCheckSnapshot[] {
  const row = storage.db
    .prepare(`SELECT checks_json FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = ?`)
    .get(workItemId, headSha) as { checks_json: string | null } | undefined;
  if (!row?.checks_json) return [];
  try {
    return JSON.parse(row.checks_json) as CiCheckSnapshot[];
  } catch {
    return [];
  }
}
