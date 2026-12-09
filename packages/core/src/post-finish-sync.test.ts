import { openStorage } from "@mydevtodos/storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { refreshCiCacheFromChecks } from "./github.js";
import { syncCiForWorkItem } from "./post-finish.js";

describe("syncCiForWorkItem", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    process.env.GITHUB_OWNER = "org";
    process.env.GITHUB_REPO = "repo";
    process.env.GITHUB_TOKEN = "ghp_test";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    delete process.env.GITHUB_OWNER;
    delete process.env.GITHUB_REPO;
    delete process.env.GITHUB_TOKEN;
    delete process.env.GITHUB_APP_ID;
  });

  it("reads check-runs for PR head and updates gate cache (T1.8)", async () => {
    const storage = openStorage(":memory:");
    const workItemId = "github:77";
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 4, 'u', 'head77', 'b', datetime('now'))`,
      )
      .run(workItemId);

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        check_runs: [
          { name: "verify (22)", conclusion: "success", app: { slug: "github-actions" } },
          { name: "verify (24)", conclusion: "success", app: { slug: "github-actions" } },
        ],
      }),
    });

    await syncCiForWorkItem(storage, workItemId);

    const status = storage.db
      .prepare(`SELECT status FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = 'head77'`)
      .get(workItemId) as { status: string };
    expect(status.status).toBe("success");
    storage.db.close();
  });

  it("keeps the cached CI status and records an event when GitHub cannot read the commit", async () => {
    const storage = openStorage(":memory:");
    const workItemId = "github:78";
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 5, 'u', 'head78abc', 'b', datetime('now'))`,
      )
      .run(workItemId);
    refreshCiCacheFromChecks(storage, workItemId, "head78abc", [
      { name: "verify", conclusion: "success", app: { slug: "github-actions" } },
    ]);

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 422,
      json: async () => ({ message: "No commit found for SHA: head78abc" }),
    });

    await expect(syncCiForWorkItem(storage, workItemId)).resolves.toBeUndefined();

    const status = storage.db
      .prepare(`SELECT status FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = 'head78abc'`)
      .get(workItemId) as { status: string };
    expect(status.status).toBe("success");
    const events = storage.db
      .prepare(`SELECT event_type FROM event_ledger WHERE stream_id = ? ORDER BY id`)
      .all(workItemId) as { event_type: string }[];
    expect(events.map((e) => e.event_type)).toContain("ci.sync_failed");
    storage.db.close();
  });
});
