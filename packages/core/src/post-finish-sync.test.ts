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
import { resyncGateItems, syncCiForWorkItem } from "./post-finish.js";

function seedItem(storage: ReturnType<typeof openStorage>, id: string, stage: string | null) {
  storage.db
    .prepare(
      `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, updated_at)
       VALUES (?, 'github', ?, 't', 'b', '', ?, datetime('now'))`,
    )
    .run(id, id.split(":")[1] ?? id, stage);
}

function seedPr(
  storage: ReturnType<typeof openStorage>,
  id: string,
  url: string,
  sha: string,
  number = 4,
) {
  storage.db
    .prepare(
      `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
       VALUES (?, ?, ?, ?, 'b', datetime('now'))`,
    )
    .run(id, number, url, sha);
}

const fetchMock = vi.fn();
type Call = { url: string; method: string; body: unknown };
/** Answers GitHub calls by URL; every answer is a successful 200 unless said otherwise. */
function routeFetch(handler: (url: string, init?: RequestInit) => unknown, calls: Call[] = []) {
  fetchMock.mockImplementation(async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({
      url,
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    const answer = handler(url, init);
    if (answer instanceof Response) return answer;
    return {
      ok: true,
      status: 200,
      json: async () => answer,
      headers: { get: () => null },
    };
  });
  return calls;
}
const PR_URL = "https://github.com/org/repo/pull/4";
function prRead(head: string, ref = "b") {
  return {
    number: 4,
    state: "open",
    html_url: PR_URL,
    head: { sha: head, ref },
    base: { ref: "main" },
  };
}
const SUITES_DONE = {
  check_suites: [
    { id: 1, status: "completed", conclusion: "success", app: { slug: "github-actions" } },
  ],
};
describe("syncCiForWorkItem", () => {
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
    const calls = routeFetch((url) =>
      url.includes("/check-runs")
        ? {
            check_runs: [
              { name: "verify (22)", conclusion: "success", app: { slug: "github-actions" } },
              { name: "verify (24)", conclusion: "success", app: { slug: "github-actions" } },
            ],
          }
        : SUITES_DONE,
    );

    await syncCiForWorkItem(storage, workItemId);

    const status = storage.db
      .prepare(`SELECT status FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = 'head77'`)
      .get(workItemId) as { status: string };
    expect(status.status).toBe("success");
    expect(calls.map((call) => call.url.split("/").slice(-1)[0])).toEqual([
      "check-runs?per_page=100&page=1",
      "check-suites?per_page=100&page=1",
    ]);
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

    routeFetch(
      () =>
        new Response(JSON.stringify({ message: "No commit found for SHA: head78abc" }), {
          status: 422,
        }),
    );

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
    seedPr(storage, inside, PR_URL, "head81abc");
    seedPr(storage, outside, "https://github.com/someone/else/pull/9", "head82abc");
    process.env.GITHUB_APP_ID = "123";
    process.env.GITHUB_APP_PRIVATE_KEY = "not-a-key";
    process.env.GITHUB_APP_INSTALLATION_ID = "456";
    const calls = routeFetch((url) => {
      if (url.endsWith("/access_tokens")) {
        return { token: "ghs_test", expires_at: "later" };
      }
      if (url.includes("/pulls/4")) return prRead("head81abc");
      if (url.includes("/check-runs")) {
        return {
          check_runs: [{ name: "verify", conclusion: "success", app: { slug: "github-actions" } }],
        };
      }
      return SUITES_DONE;
    });

    await syncCiForWorkItem(storage, inside);
    await syncCiForWorkItem(storage, outside);

    const published = calls.filter(
      (call) => call.method === "POST" && call.url.endsWith("/check-runs"),
    );
    expect(published).toHaveLength(1);
    expect(published[0]?.url).toContain("/repos/org/repo/check-runs");
    storage.db.close();
  });

  it("updates the gate check in place on a repeated sync of the same commit", async () => {
    const storage = openStorage(":memory:");
    const id = "github:86";
    seedItem(storage, id, "verify");
    seedPr(storage, id, PR_URL, "head86abc");
    process.env.GITHUB_APP_ID = "123";
    process.env.GITHUB_APP_PRIVATE_KEY = "not-a-key";
    process.env.GITHUB_APP_INSTALLATION_ID = "456";
    const calls = routeFetch((url, init) => {
      if (url.endsWith("/access_tokens")) return { token: "ghs_test", expires_at: "later" };
      if (init?.method === "POST" && url.endsWith("/check-runs")) return { id: 4242 };
      if (url.includes("/pulls/4")) return prRead("head86abc");
      if (url.includes("/check-runs")) {
        return {
          check_runs: [{ name: "verify", conclusion: "success", app: { slug: "github-actions" } }],
        };
      }
      return SUITES_DONE;
    });

    await syncCiForWorkItem(storage, id);
    await syncCiForWorkItem(storage, id);

    expect(
      calls.filter((call) => call.method === "POST" && call.url.endsWith("/check-runs")),
    ).toHaveLength(1);
    expect(calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
    storage.db.close();
  });

  it("sends an item in Review back to Verify when GitHub reports a new head (T1.15 acc #3)", async () => {
    const storage = openStorage(":memory:");
    const id = "github:87";
    seedItem(storage, id, "review");
    seedPr(storage, id, PR_URL, "head87old");
    refreshCiCacheFromChecks(storage, id, "head87old", [
      { name: "verify", conclusion: "success", app: { slug: "github-actions" } },
    ]);
    routeFetch((url) => {
      if (url.includes("/pulls/4")) return prRead("head87new", "b2");
      if (url.includes("/check-runs")) {
        return {
          check_runs: [{ name: "verify", conclusion: "pending", app: { slug: "github-actions" } }],
        };
      }
      return { check_suites: [{ id: 1, status: "in_progress", app: { slug: "github-actions" } }] };
    });

    await syncCiForWorkItem(storage, id);

    const item = storage.db.prepare(`SELECT stage_key FROM work_items WHERE id = ?`).get(id) as {
      stage_key: string;
    };
    expect(item.stage_key).toBe("verify");
    const pr = storage.db
      .prepare(`SELECT head_sha, branch FROM pull_requests WHERE work_item_id = ?`)
      .get(id) as { head_sha: string; branch: string | null };
    expect(pr).toEqual({ head_sha: "head87new", branch: "b2" });
    const events = storage.db
      .prepare(`SELECT event_type, payload FROM event_ledger WHERE stream_id = ? ORDER BY id`)
      .all(id) as { event_type: string; payload: string }[];
    expect(events.map((e) => e.event_type)).toContain("pull_request.head_changed");
    expect(events.map((e) => e.event_type)).toContain("work_item.stage_entered");
    // The new head starts as pending; the evidence of the old head stays as history.
    const cache = storage.db
      .prepare(`SELECT head_sha, status FROM gate_ci_cache WHERE work_item_id = ?`)
      .all(id) as { head_sha: string; status: string }[];
    expect(cache).toEqual(
      expect.arrayContaining([
        { head_sha: "head87old", status: "success" },
        { head_sha: "head87new", status: "pending" },
      ]),
    );
    storage.db.close();
  });

  it("resyncGateItems reads CI for items in Verify and in Review that have a pull request", async () => {
    const storage = openStorage(":memory:");
    seedItem(storage, "github:83", "verify");
    seedItem(storage, "github:84", "verify");
    seedItem(storage, "github:85", "review");
    seedPr(storage, "github:83", "https://github.com/org/repo/pull/3", "head83abc", 3);
    seedPr(storage, "github:85", "https://github.com/org/repo/pull/5", "head85abc", 5);
    const calls = routeFetch((url) => {
      if (url.includes("/pulls/3")) {
        return { number: 3, state: "open", head: { sha: "head83abc" } };
      }
      if (url.includes("/pulls/5")) {
        return { number: 5, state: "open", head: { sha: "head85abc" } };
      }
      if (url.includes("/check-runs")) return { check_runs: [] };
      return { check_suites: [] };
    });

    const synced = await resyncGateItems(storage);

    expect(synced).toBe(2);
    expect(calls.filter((call) => call.url.includes("/check-runs"))).toHaveLength(2);
    storage.db.close();
  });
});
