import { openStorage } from "@mydevtodos/storage";
import { describe, expect, it } from "vitest";
import { registerRunner } from "./runners.js";
import { submitVerdict } from "./verdicts.js";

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
});
