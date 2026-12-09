import { openStorage } from "@mydevtodos/storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The App key in these tests is a placeholder, so token minting is replaced.
vi.mock("./github-app.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./github-app.js")>();
  return {
    ...actual,
    createInstallationAccessToken: async () => ({ token: "ghs_test", expiresAt: "later" }),
  };
});

import { refreshCiCacheFromChecks } from "./github.js";
import { resyncVerifyItems, syncCiForWorkItem } from "./post-finish.js";

function seedItem(storage: ReturnType<typeof openStorage>, id: string, stage: string | null) {
  storage.db
    .prepare(
      `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, updated_at)
       VALUES (?, 'github', ?, 't', 'b', '', ?, datetime('now'))`,
    )
    .run(id, id.split(":")[1] ?? id, stage);
}

function seedPr(storage: ReturnType<typeof openStorage>, id: string, url: string, sha: string) {
  storage.db
    .prepare(
      `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
       VALUES (?, 4, ?, ?, 'b', datetime('now'))`,
    )
    .run(id, url, sha);
}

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
    delete process.env.GITHUB_APP_PRIVATE_KEY;
    delete process.env.GITHUB_APP_INSTALLATION_ID;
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

  it("publishes the gate check only for pull requests of the served repository", async () => {
    const storage = openStorage(":memory:");
    const inside = "github:81";
    const outside = "github:82";
    seedItem(storage, inside, "verify");
    seedItem(storage, outside, "verify");
    seedPr(storage, inside, "https://github.com/org/repo/pull/4", "head81abc");
    seedPr(storage, outside, "https://github.com/someone/else/pull/9", "head82abc");
    process.env.GITHUB_APP_ID = "123";
    process.env.GITHUB_APP_PRIVATE_KEY = "not-a-key";
    process.env.GITHUB_APP_INSTALLATION_ID = "456";
    const calls: { url: string; method: string }[] = [];
    fetchMock.mockImplementation(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET" });
      if (url.endsWith("/access_tokens")) {
        return { ok: true, json: async () => ({ token: "ghs_test", expires_at: "later" }) };
      }
      return {
        ok: true,
        json: async () => ({
          check_runs: [{ name: "verify", conclusion: "success", app: { slug: "github-actions" } }],
        }),
      };
    });

    await syncCiForWorkItem(storage, inside);
    await syncCiForWorkItem(storage, outside);

    const published = calls.filter(
      (call) => call.method === "POST" && call.url.endsWith("/check-runs"),
    );
    expect(published).toHaveLength(1);
    expect(published[0].url).toContain("/repos/org/repo/check-runs");
    storage.db.close();
  });

  it("resyncVerifyItems reads CI for items waiting in Verify that have a pull request", async () => {
    const storage = openStorage(":memory:");
    seedItem(storage, "github:83", "verify");
    seedItem(storage, "github:84", "verify");
    seedItem(storage, "github:85", "review");
    seedPr(storage, "github:83", "https://github.com/org/repo/pull/3", "head83abc");
    seedPr(storage, "github:85", "https://github.com/org/repo/pull/5", "head85abc");
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ check_runs: [] }),
    });

    const synced = await resyncVerifyItems(storage);

    expect(synced).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/check-runs");
    storage.db.close();
  });
});
