import { openStorage } from "@mydevtodos/storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "./app.js";
import {
  DEFAULT_CI_SYNC_INTERVAL_MS,
  resolveCiSyncIntervalMs,
  startApp,
  startCiSyncLoop,
} from "./bootstrap.js";

describe("CI sync loop", () => {
  const fetchMock = vi.fn();
  let storage: ReturnType<typeof openStorage>;

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ check_runs: [] }) });
    vi.stubGlobal("fetch", fetchMock);
    process.env.GITHUB_OWNER = "org";
    process.env.GITHUB_REPO = "repo";
    process.env.GITHUB_TOKEN = "ghp_test";
    storage = openStorage(":memory:");
    storage.db
      .prepare(
        `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, updated_at)
         VALUES ('github:21', 'github', '21', 't', 'b', '', 'verify', datetime('now'))`,
      )
      .run();
    storage.db
      .prepare(
        `INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
         VALUES ('github:21', 2, 'https://github.com/org/repo/pull/2', 'head21abc', 'b', datetime('now'))`,
      )
      .run();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    // buildApp closes the storage itself when the app closes.
    try {
      storage.db.close();
    } catch {
      // already closed
    }
    delete process.env.GITHUB_OWNER;
    delete process.env.GITHUB_REPO;
    delete process.env.GITHUB_TOKEN;
  });

  it("reads CI once at start and then on every interval until stopped", async () => {
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const stop = startCiSyncLoop(storage, 30);
    await sleep(100);
    const running = fetchMock.mock.calls.length;
    expect(running).toBeGreaterThanOrEqual(2);
    stop();
    await sleep(100);
    expect(fetchMock.mock.calls.length).toBe(running);
  });

  it("stays off with an interval of 0", async () => {
    const stop = startCiSyncLoop(storage, 0);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalled();
    stop();
  });

  it("startApp listens with the sync loop attached and closes cleanly", async () => {
    const app = await startApp(
      buildApp({ storage, staticRoot: "/tmp/mydevtodos-missing-web" }),
      0,
      {
        storage,
        ciSyncIntervalMs: 0,
      },
    );
    expect(app.server.listening).toBe(true);
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    await app.close();
    expect(app.server.listening).toBe(false);
  });

  it("resolveCiSyncIntervalMs reads the setting and falls back to the default", () => {
    expect(resolveCiSyncIntervalMs(undefined)).toBe(DEFAULT_CI_SYNC_INTERVAL_MS);
    expect(resolveCiSyncIntervalMs("")).toBe(DEFAULT_CI_SYNC_INTERVAL_MS);
    expect(resolveCiSyncIntervalMs("0")).toBe(0);
    expect(resolveCiSyncIntervalMs("5000")).toBe(5000);
    expect(resolveCiSyncIntervalMs("soon")).toBe(DEFAULT_CI_SYNC_INTERVAL_MS);
  });
});
