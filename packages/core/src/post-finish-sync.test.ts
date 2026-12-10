import { openStorage } from "@mydevtodos/storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The App key in these tests is a placeholder, so token minting is replaced; one
// test makes it fail on purpose.
const mint = vi.hoisted(() => ({ error: null as Error | null }));
vi.mock("./github-app.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./github-app.js")>();
  return {
    ...actual,
    createInstallationAccessToken: async () => {
      if (mint.error) throw mint.error;
      return { token: "ghs_test", expiresAt: "later" };
    },
  };
});

import { recordCiStatus } from "./gates.js";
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

function cacheStatus(
  storage: ReturnType<typeof openStorage>,
  workItemId: string,
  headSha: string,
): string | undefined {
  return (
    storage.db
      .prepare(`SELECT status FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = ?`)
      .get(workItemId, headSha) as { status: string } | undefined
  )?.status;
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
    // The names CI must show are configuration; these tests require one check.
    process.env.MDT_REQUIRED_CI_CHECKS = "verify";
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
    delete process.env.MDT_REQUIRED_CI_CHECKS;
    mint.error = null;
  });

  it("records a failed token mint and reads nothing, instead of throwing", async () => {
    const storage = openStorage(":memory:");
    const id = "github:87";
    seedItem(storage, id, "verify");
    seedPr(storage, id, PR_URL, "head87abc");
    const calls = routeFetch(() => SUITES_DONE);
    process.env.GITHUB_APP_ID = "1";
    process.env.GITHUB_APP_PRIVATE_KEY = "not-a-key";
    process.env.GITHUB_APP_INSTALLATION_ID = "2";
    delete process.env.GITHUB_TOKEN;
    mint.error = new Error("installation token failed: HTTP 422");

    await expect(syncCiForWorkItem(storage, id)).resolves.toBeUndefined();
    const readEvents = () =>
      storage.db
        .prepare(
          `SELECT payload FROM event_ledger WHERE stream_id = ? AND event_type = 'ci.sync_failed'`,
        )
        .all(id) as { payload: string }[];
    expect(readEvents()).toHaveLength(1);
    // The shared pass fails the same way and says so once more, as a different read.
    await expect(resyncGateItems(storage)).resolves.toBe(0);

    expect(calls).toHaveLength(0);
    const events = readEvents();
    expect(events).toHaveLength(2);
    expect(JSON.parse(events[0]?.payload ?? "{}").message).toBe(
      "installation token: installation token failed: HTTP 422",
    );
    storage.db.close();
  });

  it("reads check-runs for PR head and updates gate cache (T1.8)", async () => {
    const storage = openStorage(":memory:");
    const workItemId = "github:77";
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 4, ?, 'head77abc', 'b', datetime('now'))`,
      )
      .run(workItemId, PR_URL);
    // This repository's three required jobs, all created and all successful.
    process.env.MDT_REQUIRED_CI_CHECKS =
      "verify (22),verify (24),Container images and Compose smoke";
    const calls = routeFetch((url) =>
      url.includes("/pulls/4")
        ? prRead("head77abc")
        : url.includes("/check-runs")
          ? {
              check_runs: [
                { name: "verify (22)", conclusion: "success", app: { slug: "github-actions" } },
                { name: "verify (24)", conclusion: "success", app: { slug: "github-actions" } },
                {
                  name: "Container images and Compose smoke",
                  conclusion: "success",
                  app: { slug: "github-actions" },
                },
              ],
            }
          : SUITES_DONE,
    );

    await syncCiForWorkItem(storage, workItemId);

    const status = storage.db
      .prepare(`SELECT status FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = 'head77abc'`)
      .get(workItemId) as { status: string };
    expect(status.status).toBe("success");
    expect(calls.map((call) => call.url.split("/").slice(-1)[0])).toEqual([
      "4",
      "check-runs?per_page=100&page=1",
      "check-suites?per_page=100&page=1",
    ]);
    storage.db.close();
  });

  it("marks a cached success as unknown and records an event when GitHub cannot read the commit", async () => {
    const storage = openStorage(":memory:");
    const workItemId = "github:78";
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES (?, 5, ?, 'head78abc', 'b', datetime('now'))`,
      )
      .run(workItemId, PR_URL.replace("/pull/4", "/pull/5"));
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
    // Nobody can vouch for the success any more: it stops counting until a read confirms it.
    expect(status.status).toBe("unknown");
    const events = storage.db
      .prepare(`SELECT event_type FROM event_ledger WHERE stream_id = ? ORDER BY id`)
      .all(workItemId) as { event_type: string }[];
    expect(events.map((e) => e.event_type)).toContain("ci.sync_failed");
    storage.db.close();
  });

  it("is not success while an Actions suite is still running, even when every named check concluded", async () => {
    const storage = openStorage(":memory:");
    const id = "github:95";
    seedItem(storage, id, "verify");
    seedPr(storage, id, PR_URL, "head95abc");
    // A job that has not started yet has no check run; the suite says CI is not done.
    routeFetch((url) => {
      if (url.includes("/pulls/4")) return prRead("head95abc");
      if (url.includes("/check-runs")) {
        return {
          check_runs: [{ name: "verify", conclusion: "success", app: { slug: "github-actions" } }],
        };
      }
      return {
        check_suites: [{ id: 1, status: "in_progress", app: { slug: "github-actions" } }],
      };
    });

    await syncCiForWorkItem(storage, id);

    expect(
      storage.db
        .prepare(
          `SELECT status FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = 'head95abc'`,
        )
        .get(id),
    ).toMatchObject({ status: "pending" });
    storage.db.close();
  });

  it("refuses a pull request answer that is not the pull request it asked about", async () => {
    const storage = openStorage(":memory:");
    const id = "github:96";
    seedItem(storage, id, "verify");
    seedPr(storage, id, PR_URL, "head96abc");
    const calls = routeFetch(() => SUITES_DONE);

    await expect(syncCiForWorkItem(storage, id)).resolves.toBeUndefined();

    expect(calls.some((call) => call.url.includes("/check-runs"))).toBe(false);
    const events = storage.db
      .prepare(
        `SELECT payload FROM event_ledger WHERE stream_id = ? AND event_type = 'ci.sync_failed'`,
      )
      .all(id) as { payload: string }[];
    expect(events).toHaveLength(1);
    expect(JSON.parse(events[0]?.payload ?? "{}").message).toContain("not pull request #4");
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
    // The second sync found the same conclusion and text: no request.
    expect(calls.filter((call) => call.method === "PATCH")).toHaveLength(0);

    // CI changes: the same check run is updated in place.
    const later = routeFetch((url, init) => {
      if (url.endsWith("/access_tokens")) return { token: "ghs_test", expires_at: "later" };
      if (init?.method === "POST" && url.endsWith("/check-runs")) return { id: 4242 };
      if (url.includes("/pulls/4")) return prRead("head86abc");
      if (url.includes("/check-runs")) {
        return {
          check_runs: [{ name: "verify", conclusion: "failure", app: { slug: "github-actions" } }],
        };
      }
      return SUITES_DONE;
    });
    await syncCiForWorkItem(storage, id);
    const patches = later.filter((call) => call.method === "PATCH");
    expect(patches).toHaveLength(1);
    expect(patches[0]?.body).toMatchObject({ conclusion: "failure" });
    storage.db.close();
  });

  it("withholds CI evidence when the candidate pull request is closed", async () => {
    const storage = openStorage(":memory:");
    const id = "github:88";
    seedItem(storage, id, "review");
    seedPr(storage, id, PR_URL, "head88abc");
    refreshCiCacheFromChecks(storage, id, "head88abc", [
      { name: "verify", conclusion: "success", app: { slug: "github-actions" } },
    ]);
    const calls = routeFetch((url) =>
      url.includes("/pulls/4") ? { ...prRead("head88abc"), state: "closed" } : SUITES_DONE,
    );

    await syncCiForWorkItem(storage, id);
    await syncCiForWorkItem(storage, id);

    const status = storage.db
      .prepare(`SELECT status FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = 'head88abc'`)
      .get(id) as { status: string };
    expect(status.status).toBe("failure");
    expect(calls.some((call) => call.url.includes("/check-runs"))).toBe(false);
    const events = storage.db
      .prepare(
        `SELECT payload FROM event_ledger WHERE stream_id = ? AND event_type = 'ci.sync_failed'`,
      )
      .all(id) as { payload: string }[];
    expect(events).toHaveLength(1);
    expect(JSON.parse(events[0]?.payload ?? "{}").message).toContain("is closed");
    storage.db.close();
  });

  it("reads no CI evidence for a pull request link outside the served repository", async () => {
    const storage = openStorage(":memory:");
    const id = "github:89";
    seedItem(storage, id, "review");
    seedPr(storage, id, "https://github.com/someone/else/pull/1", "main1234abc");
    const calls = routeFetch(() => SUITES_DONE);

    await syncCiForWorkItem(storage, id);

    expect(
      storage.db
        .prepare(
          `SELECT status FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = 'main1234abc'`,
        )
        .get(id),
    ).toMatchObject({ status: "failure" });
    expect(calls.map((call) => call.url)).toEqual([]);
    storage.db.close();
  });

  it("fails CI on the Actions suite that finished badly, while another is still running", async () => {
    const storage = openStorage(":memory:");
    const id = "github:99";
    seedItem(storage, id, "verify");
    seedPr(storage, id, PR_URL, "head99abc");
    process.env.MDT_REQUIRED_CI_CHECKS = "verify";
    routeFetch((url) => {
      if (url.includes("/pulls/4")) return prRead("head99abc");
      if (url.includes("/check-runs")) {
        return {
          check_runs: [{ name: "verify", conclusion: "success", app: { slug: "github-actions" } }],
        };
      }
      return {
        check_suites: [
          { id: 1, status: "in_progress", conclusion: null, app: { slug: "github-actions" } },
          { id: 2, status: "completed", conclusion: "failure", app: { slug: "github-actions" } },
        ],
      };
    });

    await syncCiForWorkItem(storage, id);

    expect(cacheStatus(storage, id, "head99abc")).toBe("failure");
    storage.db.close();
  });

  it("ignores suites that are not GitHub Actions, such as the gate's own check run", async () => {
    const storage = openStorage(":memory:");
    const id = "github:97";
    seedItem(storage, id, "verify");
    seedPr(storage, id, PR_URL, "head97abc");
    // mydevtodos/gates is published as in_progress while the gate is pending: its
    // suite never completes before CI does, and must not hold CI back or fail it.
    const gateSuite: {
      id: number;
      status: string;
      conclusion: string | null;
      app: { slug: string };
    } = {
      id: 9,
      status: "in_progress",
      conclusion: null,
      app: { slug: "mydevtodos" },
    };
    let actions: Record<string, unknown> = {
      id: 1,
      status: "completed",
      conclusion: "success",
      app: { slug: "github-actions" },
    };
    process.env.MDT_REQUIRED_CI_CHECKS = "verify (22)";
    routeFetch((url) => {
      if (url.includes("/pulls/4")) return prRead("head97abc");
      if (url.includes("/check-runs")) {
        return {
          check_runs: [
            { name: "verify (22)", conclusion: "success", app: { slug: "github-actions" } },
            { name: "mydevtodos/gates", conclusion: null, app: { slug: "mydevtodos" } },
          ],
        };
      }
      return { check_suites: [gateSuite, actions] };
    });

    const cached = () =>
      (
        storage.db
          .prepare(
            `SELECT status FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = 'head97abc'`,
          )
          .get(id) as { status: string } | undefined
      )?.status;
    await syncCiForWorkItem(storage, id);
    expect(cached()).toBe("success");

    // An Actions suite still running is not hidden by a completed suite of another app.
    gateSuite.status = "completed";
    gateSuite.conclusion = "success";
    actions = { ...actions, id: 2, status: "queued", conclusion: null };
    await syncCiForWorkItem(storage, id);
    expect(cached()).toBe("pending");

    // A failed Actions suite is a failure even beside a successful foreign suite.
    actions = { ...actions, id: 3, status: "completed", conclusion: "failure" };
    await syncCiForWorkItem(storage, id);
    expect(cached()).toBe("failure");
    storage.db.close();
  });

  it("fails CI when a completed GitHub Actions suite did not succeed", async () => {
    const storage = openStorage(":memory:");
    const id = "github:90";
    seedItem(storage, id, "verify");
    seedPr(storage, id, PR_URL, "head90abc");
    // The image job failed; its check run is not one of the required names.
    routeFetch((url) => {
      if (url.includes("/pulls/4")) return prRead("head90abc");
      if (url.includes("/check-runs")) {
        return {
          check_runs: [
            { name: "verify (22)", conclusion: "success", app: { slug: "github-actions" } },
            { name: "verify (24)", conclusion: "success", app: { slug: "github-actions" } },
            { name: "images", conclusion: "failure", app: { slug: "github-actions" } },
          ],
        };
      }
      return {
        check_suites: [
          { id: 1, status: "completed", conclusion: "failure", app: { slug: "github-actions" } },
        ],
      };
    });

    await syncCiForWorkItem(storage, id);

    expect(
      storage.db
        .prepare(
          `SELECT status FROM gate_ci_cache WHERE work_item_id = ? AND head_sha = 'head90abc'`,
        )
        .get(id),
    ).toMatchObject({ status: "failure" });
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

  it("takes every cached success off the table when the shared token cannot be minted", async () => {
    const storage = openStorage(":memory:");
    seedItem(storage, "github:81", "verify");
    seedItem(storage, "github:82", "review");
    seedItem(storage, "github:83", "verify");
    seedPr(storage, "github:81", PR_URL, "head81abc");
    seedPr(storage, "github:82", "https://github.com/org/repo/pull/5", "head82abc", 5);
    seedPr(storage, "github:83", "https://github.com/org/repo/pull/6", "head83abc", 6);
    for (const [id, head] of [
      ["github:81", "head81abc"],
      ["github:81", "head81old"],
      ["github:82", "head82abc"],
    ] as const) {
      recordCiStatus(storage, id, head, "success");
    }
    recordCiStatus(storage, "github:83", "head83abc", "pending");
    // The App is configured, so the pass mints one shared token before any item.
    process.env.GITHUB_APP_ID = "123";
    process.env.GITHUB_APP_PRIVATE_KEY = "not-a-key";
    process.env.GITHUB_APP_INSTALLATION_ID = "456";
    delete process.env.GITHUB_TOKEN;
    mint.error = new Error("installation token failed: HTTP 422");
    const calls = routeFetch(() => SUITES_DONE);

    expect(await resyncGateItems(storage)).toBe(0);

    expect(calls).toHaveLength(0);
    expect(cacheStatus(storage, "github:81", "head81abc")).toBe("unknown");
    expect(cacheStatus(storage, "github:81", "head81old")).toBe("unknown");
    expect(cacheStatus(storage, "github:82", "head82abc")).toBe("unknown");
    expect(cacheStatus(storage, "github:83", "head83abc")).toBe("pending");
    // One event per tracked item, whether it had one green head, two, or none.
    const total = storage.db
      .prepare("SELECT COUNT(*) AS n FROM event_ledger WHERE event_type = 'ci.sync_failed'")
      .get() as { n: number };
    expect(total.n).toBe(3);
    for (const id of ["github:81", "github:82", "github:83"]) {
      const events = storage.db
        .prepare(
          `SELECT payload FROM event_ledger WHERE stream_id = ? AND event_type = 'ci.sync_failed'`,
        )
        .all(id) as { payload: string }[];
      expect(events).toHaveLength(1);
      expect(events[0].payload).toContain("installation token failed: HTTP 422");
    }
    storage.db.close();
  });

  it("gives no CI evidence when the card's link and its number name different pull requests", async () => {
    const storage = openStorage(":memory:");
    seedItem(storage, "github:98", "verify");
    // The link says pull request 4, the number says 5.
    seedPr(storage, "github:98", PR_URL, "head98abc", 5);
    recordCiStatus(storage, "github:98", "head98abc", "success");
    const calls = routeFetch((url) =>
      url.includes("/check-runs") ? { check_runs: [] } : SUITES_DONE,
    );

    await syncCiForWorkItem(storage, "github:98");

    expect(calls).toHaveLength(0);
    expect(cacheStatus(storage, "github:98", "head98abc")).toBe("failure");
    const events = storage.db
      .prepare(
        `SELECT payload FROM event_ledger WHERE stream_id = ? AND event_type = 'ci.sync_failed'`,
      )
      .all("github:98") as { payload: string }[];
    expect(events).toHaveLength(1);
    expect(events[0].payload).toContain("names #4 and the card says #5");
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
        return {
          ...prRead("head83abc"),
          number: 3,
          html_url: "https://github.com/org/repo/pull/3",
        };
      }
      if (url.includes("/pulls/5")) {
        return {
          ...prRead("head85abc"),
          number: 5,
          html_url: "https://github.com/org/repo/pull/5",
        };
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
