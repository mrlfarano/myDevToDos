import { openStorage } from "@mydevtodos/storage";
import { describe, expect, it } from "vitest";
import { finishRun } from "./finish-run.js";
import { registerRunner } from "./runners.js";

describe("finishRun", () => {
  function seededRun(storage: ReturnType<typeof openStorage>, runnerId: string) {
    const workItemId = "github:21";
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
         VALUES (?, 'github', '21', 't', 'b', 'x', 'build', 'x', 0, datetime('now'))`,
      )
      .run(workItemId);
    storage.db
      .prepare(
        `INSERT INTO runs (id, work_item_id, stage_key, stage_entry_key, status, runner_id, created_at, updated_at)
         VALUES ('run-x', ?, 'build', 'build-21', 'running', ?, datetime('now'), datetime('now'))`,
      )
      .run(workItemId, runnerId);
    return workItemId;
  }

  it("stores a delivered result once: the same payload again is a duplicate, a different one is refused", () => {
    const storage = openStorage(":memory:");
    const runner = registerRunner(storage, "impl", "tok", "implementer");
    const workItemId = seededRun(storage, runner.id);
    const payload = {
      status: "succeeded" as const,
      events: [{ eventType: "message", payload: { text: "done" } }],
    };

    expect(finishRun(storage, "run-x", workItemId, payload)).toEqual({
      ok: true,
      duplicate: false,
    });
    expect(finishRun(storage, "run-x", workItemId, payload)).toEqual({
      ok: true,
      duplicate: true,
    });
    const refused = finishRun(storage, "run-x", workItemId, {
      ...payload,
      status: "failed",
      blockedReason: "publish_failed",
    });
    expect(refused).toMatchObject({
      ok: false,
      error: "run_already_finished",
      status: "succeeded",
    });
    // A retry of the refused result is refused again, and stores nothing more.
    expect(finishRun(storage, "run-x", workItemId, { ...payload, status: "failed" })).toMatchObject(
      {
        ok: false,
        error: "run_already_finished",
      },
    );

    const events = storage.db
      .prepare(`SELECT COUNT(*) AS n FROM run_events WHERE run_id = 'run-x'`)
      .get() as { n: number };
    expect(events.n).toBe(1);
    const run = storage.db
      .prepare(`SELECT status, blocked_reason FROM runs WHERE id = 'run-x'`)
      .get() as { status: string; blocked_reason: string | null };
    expect(run).toEqual({ status: "succeeded", blocked_reason: null });
    storage.db.close();
  });

  it("refuses a late result for a run already marked lost and keeps its events once", () => {
    const storage = openStorage(":memory:");
    const runner = registerRunner(storage, "impl", "tok", "implementer");
    const workItemId = seededRun(storage, runner.id);
    storage.db
      .prepare(
        `UPDATE runs SET status = 'failed', blocked_reason = 'runner_lost' WHERE id = 'run-x'`,
      )
      .run();
    const late = {
      status: "succeeded" as const,
      events: [{ eventType: "message", payload: { text: "late" } }],
    };

    expect(finishRun(storage, "run-x", workItemId, late)).toMatchObject({
      ok: false,
      error: "run_already_finished",
      status: "failed",
    });
    expect(finishRun(storage, "run-x", workItemId, late)).toMatchObject({
      ok: false,
      error: "run_already_finished",
    });
    const run = storage.db
      .prepare(`SELECT status, blocked_reason FROM runs WHERE id = 'run-x'`)
      .get() as { status: string; blocked_reason: string | null };
    expect(run).toEqual({ status: "failed", blocked_reason: "runner_lost" });
    const events = storage.db
      .prepare(`SELECT COUNT(*) AS n FROM run_events WHERE run_id = 'run-x'`)
      .get() as { n: number };
    expect(events.n).toBe(1);
    const ledger = storage.db
      .prepare(`SELECT event_type FROM event_ledger WHERE stream_id = ?`)
      .all(workItemId) as { event_type: string }[];
    expect(ledger.map((row) => row.event_type)).toContain("run.result_rejected");
    storage.db.close();
  });

  it("answers run_not_found for a run of another work item", () => {
    const storage = openStorage(":memory:");
    const runner = registerRunner(storage, "impl", "tok", "implementer");
    seededRun(storage, runner.id);
    expect(finishRun(storage, "run-x", "github:other", { status: "succeeded" })).toEqual({
      ok: false,
      error: "run_not_found",
      status: null,
    });
    storage.db.close();
  });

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
