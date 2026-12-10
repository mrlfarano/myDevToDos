import { openStorage } from "@mydevtodos/storage";
import { describe, expect, it } from "vitest";
import { canLeaveVerify, getReviewerVerdict, recordCiStatus } from "./gates.js";
import { getPullRequest } from "./github.js";
import { gateConclusion } from "./post-finish.js";
import { claimNextRun, registerRunner } from "./runners.js";
import { recordReviewerVerdict } from "./verdicts.js";

/** A reviewer run that succeeded, claimed by `reviewer` with the item's candidate and criteria. */
function succeededReviewerRun(
  storage: ReturnType<typeof openStorage>,
  workItemId: string,
  reviewer: { id: string },
) {
  const runId = `run-${workItemId}`;
  const assigned = storage.db
    .prepare(
      `SELECT p.head_sha, w.delegate_body_sha256 FROM work_items w
       LEFT JOIN pull_requests p ON p.work_item_id = w.id WHERE w.id = ?`,
    )
    .get(workItemId) as { head_sha: string | null; delegate_body_sha256: string | null };
  storage.db
    .prepare(
      `INSERT INTO runs (id, work_item_id, stage_key, stage_entry_key, role, status, runner_id, head_sha,
         criteria_sha256, created_at, updated_at)
       VALUES (?, ?, 'verify', ?, 'reviewer', 'succeeded', ?, ?, ?, datetime('now'), datetime('now'))`,
    )
    .run(
      runId,
      workItemId,
      `${runId}:entry`,
      reviewer.id,
      assigned.head_sha,
      assigned.delegate_body_sha256,
    );
  return runId;
}

function seedVerifyItem(storage: ReturnType<typeof openStorage>, hostId: string, headSha: string) {
  const id = `github:${hostId}`;
  storage.db
    .prepare(
      `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
       VALUES (?, 'github', ?, 't', 'b', 'x', 'verify', 'x', 0, datetime('now'))`,
    )
    .run(id, hostId);
  storage.db
    .prepare(
      `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, base, updated_at)
       VALUES (?, 2, 'https://example/pr/2', ?, 'mdt/2', 'main', datetime('now'))`,
    )
    .run(id, headSha);
  return id;
}

describe("reviewer verdict from a run result", () => {
  it("records a pass bound to the pull request head and opens the gate with CI", () => {
    const storage = openStorage(":memory:");
    const reviewer = registerRunner(storage, "rev", "rev-token", "reviewer");
    const id = seedVerifyItem(storage, "8", "sha8bc0000");
    const outcome = recordReviewerVerdict(
      storage,
      reviewer,
      id,
      { verdict: "pass", commitSha: "sha8bc0000", details: "Criteria 1 and 2 met in the diff." },
      {
        runStatus: "succeeded",
        candidateSha: "sha8bc0000",
        runId: succeededReviewerRun(storage, id, reviewer),
      },
    );
    expect(outcome).toEqual({ accepted: true, verdict: "pass", commitSha: "sha8bc0000" });
    expect(getReviewerVerdict(storage, id, "sha8bc0000")?.verdict).toBe("pass");
    expect(gateConclusion(storage, id)).toBe("pending");
    storage.db.prepare(`DELETE FROM gate_ci_cache WHERE work_item_id = ?`).run(id);
    // A success counts under the checks required at the moment of the question.
    process.env.MDT_REQUIRED_CI_CHECKS = "verify";
    try {
      recordCiStatus(storage, id, "sha8bc0000", "success");
      expect(gateConclusion(storage, id)).toBe("success");
      expect(canLeaveVerify(storage, id).allowed).toBe(true);
    } finally {
      delete process.env.MDT_REQUIRED_CI_CHECKS;
    }
    storage.db.close();
  });

  it("refuses a verdict for a commit other than the head and logs why", () => {
    const storage = openStorage(":memory:");
    const reviewer = registerRunner(storage, "rev", "rev-token", "reviewer");
    const id = seedVerifyItem(storage, "9", "sha9bc0000");
    const outcome = recordReviewerVerdict(storage, reviewer, id, {
      verdict: "pass",
      commitSha: "other100",
    });
    expect(outcome).toEqual({ accepted: false, reason: "candidate_mismatch" });
    expect(getReviewerVerdict(storage, id, "sha9bc0000")).toBeNull();
    const refused = storage.db
      .prepare(
        `SELECT payload FROM event_ledger WHERE stream_id = ? AND event_type = 'verdict.refused'`,
      )
      .all(id) as { payload: string }[];
    expect(refused).toHaveLength(1);
    expect(JSON.parse(refused[0]?.payload ?? "{}")).toMatchObject({
      reason: "candidate_mismatch",
    });
    expect(gateConclusion(storage, id)).toBe("pending");
    storage.db.close();
  });

  it("refuses a verdict from an implementer runner", () => {
    const storage = openStorage(":memory:");
    const implementer = registerRunner(storage, "impl", "impl-token", "implementer");
    const id = seedVerifyItem(storage, "10", "sha10bc0000");
    const outcome = recordReviewerVerdict(storage, implementer, id, {
      verdict: "pass",
      commitSha: "sha10bc0000",
    });
    expect(outcome).toEqual({ accepted: false, reason: "reviewer_credential_required" });
    expect(getReviewerVerdict(storage, id, "sha10bc0000")).toBeNull();
    storage.db.close();
  });

  it("reports failure once the reviewer rejects the head", () => {
    const storage = openStorage(":memory:");
    const reviewer = registerRunner(storage, "rev", "rev-token", "reviewer");
    const id = seedVerifyItem(storage, "11", "sha11bc0000");
    recordReviewerVerdict(
      storage,
      reviewer,
      id,
      { verdict: "fail", commitSha: "sha11bc0000" },
      {
        runId: succeededReviewerRun(storage, id, reviewer),
      },
    );
    expect(gateConclusion(storage, id)).toBe("failure");
    expect(canLeaveVerify(storage, id).allowed).toBe(false);
    storage.db.close();
  });

  it("does not infer a verdict from transcript text", () => {
    // The explicit field is the only path: nothing is recorded without it.
    const storage = openStorage(":memory:");
    const reviewer = registerRunner(storage, "rev", "rev-token", "reviewer");
    const id = seedVerifyItem(storage, "12", "sha12bc0000");
    expect(recordReviewerVerdict(storage, reviewer, id, undefined)).toBeNull();
    expect(getReviewerVerdict(storage, id, "sha12bc0000")).toBeNull();
    storage.db.close();
  });

  it("keeps details redacted and bounded", () => {
    const storage = openStorage(":memory:");
    const reviewer = registerRunner(storage, "rev", "rev-token", "reviewer");
    const id = seedVerifyItem(storage, "13", "sha13bc0000");
    recordReviewerVerdict(
      storage,
      reviewer,
      id,
      {
        verdict: "pass",
        commitSha: "sha13bc0000",
        details: `token ghp_${"a".repeat(36)} ${"x".repeat(5000)}`,
      },
      { runId: succeededReviewerRun(storage, id, reviewer) },
    );
    const stored = getReviewerVerdict(storage, id, "sha13bc0000")?.details ?? "";
    expect(stored).not.toContain("a".repeat(36));
    expect(stored).toContain("[redacted]");
    expect(stored.length).toBeLessThanOrEqual(4000);
    storage.db.close();
  });
});

describe("reviewer run hand-out", () => {
  it("hands a reviewer run out only with a candidate commit", () => {
    const storage = openStorage(":memory:");
    const id = "github:14";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '14', 't', 'b', 'x', 'verify', 'x', 0, datetime('now'))`,
      )
      .run(id);
    storage.db
      .prepare(
        `INSERT INTO runs (id, work_item_id, stage_key, stage_entry_key, role, status, created_at, updated_at)
         VALUES ('run-14', ?, 'verify', 'entry-14', 'reviewer', 'queued', datetime('now'), datetime('now'))`,
      )
      .run(id);
    const reviewer = registerRunner(storage, "rev", "rev-token", "reviewer");
    expect(claimNextRun(storage, reviewer.id)).toBeNull();
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, base, updated_at)
         VALUES (?, 14, 'https://example/pr/14', 'sha14bc0000', 'mdt/14', 'main', datetime('now'))`,
      )
      .run(id);
    const assignment = claimNextRun(storage, reviewer.id);
    expect(assignment?.runId).toBe("run-14");
    expect(assignment?.candidate).toEqual({
      headSha: "sha14bc0000",
      pullRequestNumber: 14,
      pullRequestUrl: "https://example/pr/14",
      branch: "mdt/14",
      base: "main",
    });
    expect(getPullRequest(storage, id)?.base).toBe("main");
    storage.db.close();
  });
});
