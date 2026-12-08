import { openStorage } from "@mydevtodos/storage";
import { describe, expect, it } from "vitest";
import { finishRun } from "./finish-run.js";
import { registerRunner } from "./runners.js";

describe("finishRun", () => {
  it("marks CI pending when PR head advances (T1.15 acc #3)", () => {
    const storage = openStorage(":memory:");
    const runner = registerRunner(storage, "impl", "tok", "implementer");
    const workItemId = "github:11";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '11', 't', 'b', 'x', 'build', 'x', 0, datetime('now'))`,
      )
      .run(workItemId);
    storage.db
      .prepare(
        `INSERT INTO runs (id, work_item_id, stage_key, stage_entry_key, status, runner_id, created_at, updated_at)
         VALUES ('run-a', ?, 'build', 'build-1', 'running', ?, datetime('now'), datetime('now'))`,
      )
      .run(workItemId, runner.id);
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 1, 'https://example/pr/1', 'aaaa', 'mdt/a', datetime('now'))`,
      )
      .run(workItemId);
    storage.db
      .prepare(
        `INSERT INTO gate_ci_cache (work_item_id, head_sha, status, updated_at)
         VALUES (?, 'aaaa', 'success', datetime('now'))`,
      )
      .run(workItemId);

    finishRun(storage, "run-a", workItemId, {
      status: "succeeded",
      pullRequest: {
        number: 1,
        url: "https://example/pr/1",
        headSha: "bbbb",
        branch: "mdt/a",
      },
    });

    const row = storage.db
      .prepare(`SELECT status FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = 'bbbb'`)
      .get(workItemId) as { status: string } | undefined;
    expect(row?.status).toBe("pending");
    storage.db.close();
  });
});
