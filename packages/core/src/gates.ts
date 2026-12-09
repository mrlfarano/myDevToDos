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
): GateAttemptResult {
  if (targetStageKey.toLowerCase() === "review") {
    return canLeaveVerify(storage, workItemId);
  }
  return { allowed: true };
}

export function applyStageLabels(labels: string[], targetStageKey: string): string[] {
  const withoutStages = labels.filter((label) => stageKeyFromLabel(label) === null);
  return [...withoutStages, `stage:${targetStageKey}`];
}

export function canLeaveVerify(storage: Storage, workItemId: string): GateAttemptResult {
  const pr = storage.db
    .prepare(`SELECT head_sha FROM pull_requests WHERE work_item_id = ?`)
    .get(workItemId) as { head_sha: string | null } | undefined;
  const headSha = pr?.head_sha;
  const missing: string[] = [];
  if (!headSha) missing.push("head_commit");

  const verdict = headSha
    ? (storage.db
        .prepare(
          `SELECT verdict FROM verdicts WHERE work_item_id = ? AND commit_sha = ? AND role = 'reviewer'`,
        )
        .get(workItemId, headSha) as { verdict: string } | undefined)
    : undefined;
  if (verdict?.verdict !== "pass") missing.push("independent_verdict");

  const ci = storage.db
    .prepare(`SELECT status FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = ?`)
    .get(workItemId, headSha ?? "") as { status: string } | undefined;
  if (ci?.status !== "success") missing.push("ci_success");

  if (missing.length > 0) {
    return { allowed: false, reason: "gate_blocked", missing };
  }
  return { allowed: true };
}

export function recordVerdict(
  storage: Storage,
  workItemId: string,
  commitSha: string,
  role: string,
  verdict: "pass" | "fail",
  submittedBy: string,
  details?: string,
): void {
  const id = sha256(`${workItemId}:${commitSha}:${role}:${submittedBy}`);
  storage.db
    .prepare(
      `INSERT INTO verdicts (id, work_item_id, commit_sha, role, verdict, details, submitted_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(work_item_id, commit_sha, role) DO UPDATE SET
         verdict = excluded.verdict, details = excluded.details, submitted_by = excluded.submitted_by`,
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
    );
  appendEvent(storage, workItemId, "verdict.recorded", { commitSha, role, verdict });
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
};

/** The reviewer verdict bound to one commit of a work item, newest wins per commit and role. */
export function getReviewerVerdict(
  storage: Storage,
  workItemId: string,
  headSha: string,
): ReviewerVerdict | null {
  const row = storage.db
    .prepare(
      `SELECT verdict, details, submitted_by, created_at FROM verdicts
       WHERE work_item_id = ? AND commit_sha = ? AND role = 'reviewer'`,
    )
    .get(workItemId, headSha) as
    | { verdict: string; details: string | null; submitted_by: string; created_at: string }
    | undefined;
  if (!row || (row.verdict !== "pass" && row.verdict !== "fail")) return null;
  return {
    verdict: row.verdict,
    details: row.details,
    submittedBy: row.submitted_by,
    createdAt: row.created_at,
  };
}

export function gateCheckName(): string {
  return GATE_CHECK_NAME;
}

export function requiredCiContexts(): string[] {
  return [...REQUIRED_CI];
}
