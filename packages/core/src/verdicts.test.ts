import { openStorage } from "@mydevtodos/storage";
import { describe, expect, it } from "vitest";
import { getReviewerVerdict } from "./gates.js";
import { registerRunner } from "./runners.js";
import { recordReviewerVerdict, submitVerdict } from "./verdicts.js";

describe("independent verdict", () => {
  it("refuses verdict from implementer credential", () => {
    const storage = openStorage(":memory:");
    const impl = registerRunner(storage, "impl", "impl-token", "implementer");
    const id = "github:5";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '5', 't', 'b', 'x', 'verify', 'x', 0, datetime('now'))`,
      )
      .run(id);
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 1, 'u', 'deadbeef', 'b', datetime('now'))`,
      )
      .run(id);
    const result = submitVerdict(storage, impl, id, "deadbeef", "pass");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("reviewer_credential_required");
    storage.db.close();
  });

  it("refuses verdict for a commit other than PR head (T1.16 acc #1)", () => {
    const storage = openStorage(":memory:");
    const reviewer = registerRunner(storage, "rev", "rev-token", "reviewer");
    const id = "github:6";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '6', 't', 'b', 'x', 'verify', 'x', 0, datetime('now'))`,
      )
      .run(id);
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 1, 'u', 'deadbeef', 'b', datetime('now'))`,
      )
      .run(id);
    const result = submitVerdict(storage, reviewer, id, "cafebabe", "pass");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("commit_mismatch");
    storage.db.close();
  });

  it("binds a verdict to the criteria the run was assigned", () => {
    const storage = openStorage(":memory:");
    const reviewer = registerRunner(storage, "rev", "rev-token", "reviewer");
    const id = "github:7";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '7', 't', 'b', 'x', 'verify', 'assigned-digest', 0, datetime('now'))`,
      )
      .run(id);
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 1, 'u', 'deadbeef', 'b', datetime('now'))`,
      )
      .run(id);
    const runId = "run-7";
    storage.db
      .prepare(
        `INSERT INTO runs (id, work_item_id, stage_key, stage_entry_key, role, status, created_at, updated_at)
         VALUES (?, ?, 'verify', 'run-7:entry', 'reviewer', 'succeeded', datetime('now'), datetime('now'))`,
      )
      .run(runId, id);
    const context = { runStatus: "succeeded" as const, candidateSha: "deadbeef", runId };
    // The issue changed after the assignment: the verdict is for criteria nobody authorized.
    expect(
      recordReviewerVerdict(
        storage,
        reviewer,
        id,
        { verdict: "pass", commitSha: "deadbeef", criteriaSha256: "older-digest" },
        context,
      ),
    ).toEqual({ accepted: false, reason: "criteria_changed" });
    expect(getReviewerVerdict(storage, id, "deadbeef")).toBeNull();
    // The assigned criteria are the authorized ones.
    expect(
      recordReviewerVerdict(
        storage,
        reviewer,
        id,
        { verdict: "pass", commitSha: "deadbeef", criteriaSha256: "assigned-digest" },
        context,
      ),
    ).toEqual({ accepted: true, verdict: "pass", commitSha: "deadbeef" });
    const stored = getReviewerVerdict(storage, id, "deadbeef");
    expect(stored?.verdict).toBe("pass");
    expect(stored?.criteriaSha256).toBe("assigned-digest");
    expect(stored?.runId).toBe(runId);
    storage.db.close();
  });

  it("refuses a verdict while the authorization is stale", () => {
    const storage = openStorage(":memory:");
    const reviewer = registerRunner(storage, "rev", "rev-token", "reviewer");
    const id = "github:8";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '8', 't', 'edited', 'x', 'verify', 'old-digest', 1, datetime('now'))`,
      )
      .run(id);
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 1, 'u', 'deadbeef', 'b', datetime('now'))`,
      )
      .run(id);
    expect(
      recordReviewerVerdict(
        storage,
        reviewer,
        id,
        { verdict: "pass", commitSha: "deadbeef" },
        { runStatus: "succeeded", candidateSha: "deadbeef" },
      ),
    ).toEqual({ accepted: false, reason: "criteria_changed" });
    expect(getReviewerVerdict(storage, id, "deadbeef")).toBeNull();
    storage.db.close();
  });
});
