import { openStorage } from "@mydevtodos/storage";
import { describe, expect, it } from "vitest";
import { getPullRequest } from "./github.js";
import { tryAutoReviewerVerdict } from "./post-finish.js";
import { registerRunner } from "./runners.js";

describe("tryAutoReviewerVerdict", () => {
  it("records pass when reviewer output contains PASS", async () => {
    const storage = openStorage(":memory:");
    const reviewer = registerRunner(storage, "rev", "rev-token", "reviewer");
    const id = "github:8";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '8', 't', 'b', 'x', 'verify', 'x', 0, datetime('now'))`,
      )
      .run(id);
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 2, 'u', 'sha8', 'b', datetime('now'))`,
      )
      .run(id);
    await tryAutoReviewerVerdict(storage, reviewer, id, [
      { eventType: "message", payload: { type: "message", role: "assistant", text: "PASS" } },
    ]);
    const row = storage.db
      .prepare(`SELECT verdict FROM verdicts WHERE work_item_id = ? AND commit_sha = 'sha8'`)
      .get(id) as { verdict: string };
    expect(row.verdict).toBe("pass");
    expect(getPullRequest(storage, id)?.headSha).toBe("sha8");
    storage.db.close();
  });
});
