import { openStorage } from "@mydevtodos/storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
});
