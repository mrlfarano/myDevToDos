import type { Storage } from "@mydevtodos/storage";
import { recordCiStatus } from "./gates.js";

export type PullRequestRecord = {
  workItemId: string;
  number: number | null;
  url: string;
  headSha: string | null;
  branch: string | null;
};

export function upsertPullRequest(storage: Storage, record: PullRequestRecord): void {
  storage.db
    .prepare(
      `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(work_item_id) DO UPDATE SET
         number = excluded.number,
         url = excluded.url,
         head_sha = excluded.head_sha,
         branch = excluded.branch,
         updated_at = excluded.updated_at`,
    )
    .run(
      record.workItemId,
      record.number,
      record.url,
      record.headSha,
      record.branch,
      new Date().toISOString(),
    );
}

export function getPullRequest(storage: Storage, workItemId: string): PullRequestRecord | null {
  const row = storage.db
    .prepare(
      `SELECT work_item_id, number, url, head_sha, branch FROM pull_requests WHERE work_item_id = ?`,
    )
    .get(workItemId) as
    | {
        work_item_id: string;
        number: number | null;
        url: string;
        head_sha: string | null;
        branch: string | null;
      }
    | undefined;
  if (!row) return null;
  return {
    workItemId: row.work_item_id,
    number: row.number,
    url: row.url,
    headSha: row.head_sha,
    branch: row.branch,
  };
}

/** GitHub Actions matrix jobs appear as "verify (22)" — normalize before matching. */
export function isRequiredCiCheckName(name: string): boolean {
  const base = name.replace(/\s+\(\d+\)$/, "");
  return base === "ci" || base === "verify";
}

/** CI counts only when the named check succeeded from GitHub Actions. */
export function evaluateCiChecks(
  checks: { name: string; conclusion: string | null; app?: { slug?: string } | null }[],
): "success" | "pending" | "failure" {
  const ci = checks.filter((check) => isRequiredCiCheckName(check.name));
  if (ci.length === 0) return "pending";
  const actionable = ci.filter(
    (check) => check.conclusion !== "skipped" && check.conclusion !== "neutral",
  );
  if (actionable.length === 0) return "failure";
  if (
    actionable.every(
      (check) => check.conclusion === "success" && check.app?.slug === "github-actions",
    )
  ) {
    return "success";
  }
  if (
    actionable.some(
      (check) => check.conclusion === "success" && check.app?.slug !== "github-actions",
    )
  ) {
    return "failure";
  }
  return "pending";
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
): void {
  recordCiStatus(storage, workItemId, headSha, evaluateCiChecks(checks));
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
