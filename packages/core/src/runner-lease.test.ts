import { openStorage, type Storage } from "@mydevtodos/storage";
import { afterEach, describe, expect, it } from "vitest";
import {
  consumeGitHubAppSetupState,
  isValidSetupState,
  saveGitHubAppSetupState,
} from "./github-app-setup.js";
import {
  claimNextRun,
  DEFAULT_RUNNER_LEASE_MS,
  expireLostRuns,
  registerRunner,
  resolveRunnerLeaseMs,
} from "./runners.js";
import { tokenMatches } from "./tokens.js";

function seedQueuedRun(storage: Storage, hostId: string): { itemId: string; runId: string } {
  const itemId = `github:${hostId}`;
  storage.db
    .prepare(
      `INSERT INTO work_items (id, host, host_id, title, body, body_sha256, stage_key, delegate_body_sha256, authorization_stale, updated_at)
       VALUES (?, 'github', ?, 't', 'b', 'x', 'build', 'x', 0, datetime('now'))`,
    )
    .run(itemId, hostId);
  const runId = `run-${hostId}`;
  storage.db
    .prepare(
      `INSERT INTO runs (id, work_item_id, stage_key, stage_entry_key, role, status, created_at, updated_at)
       VALUES (?, ?, 'build', ?, 'implementer', 'queued', datetime('now'), datetime('now'))`,
    )
    .run(runId, itemId, `entry-${hostId}`);
  return { itemId, runId };
}

describe("runner lease", () => {
  const originalLease = process.env.MDT_RUNNER_LEASE_MS;
  afterEach(() => {
    if (originalLease === undefined) delete process.env.MDT_RUNNER_LEASE_MS;
    else process.env.MDT_RUNNER_LEASE_MS = originalLease;
  });

  it("reads the lease from the environment with a floor", () => {
    expect(resolveRunnerLeaseMs()).toBe(DEFAULT_RUNNER_LEASE_MS);
    process.env.MDT_RUNNER_LEASE_MS = "5000";
    expect(resolveRunnerLeaseMs()).toBe(10_000);
    process.env.MDT_RUNNER_LEASE_MS = "120000";
    expect(resolveRunnerLeaseMs()).toBe(120_000);
  });

  it("fails a run whose runner stopped heartbeating and leaves live runs alone", () => {
    const storage = openStorage(":memory:");
    const lost = seedQueuedRun(storage, "21");
    const live = seedQueuedRun(storage, "22");
    const gone = registerRunner(storage, "gone", "gone-token", "implementer");
    const alive = registerRunner(storage, "alive", "alive-token", "implementer");
    expect(claimNextRun(storage, gone.id)?.runId).toBe(lost.runId);
    expect(claimNextRun(storage, alive.id)?.runId).toBe(live.runId);
    const now = Date.now();
    storage.db
      .prepare(`UPDATE runners SET last_seen_at = ? WHERE id = ?`)
      .run(new Date(now - DEFAULT_RUNNER_LEASE_MS - 60_000).toISOString(), gone.id);

    const lostRunIds = expireLostRuns(storage, DEFAULT_RUNNER_LEASE_MS, now);

    expect(lostRunIds).toEqual([lost.runId]);
    const rows = storage.db
      .prepare(`SELECT id, status, blocked_reason FROM runs WHERE id IN (?, ?) ORDER BY id`)
      .all(lost.runId, live.runId) as {
      id: string;
      status: string;
      blocked_reason: string | null;
    }[];
    expect(rows).toEqual([
      { id: lost.runId, status: "failed", blocked_reason: "runner_lost" },
      { id: live.runId, status: "running", blocked_reason: null },
    ]);
    const lostEvents = storage.db
      .prepare(`SELECT payload FROM event_ledger WHERE stream_id = ? AND event_type = 'run.lost'`)
      .all(lost.itemId) as { payload: string }[];
    expect(lostEvents).toHaveLength(1);
    expect(JSON.parse(lostEvents[0]?.payload ?? "{}")).toMatchObject({
      runId: lost.runId,
      reason: "runner_lost",
    });
    expect(expireLostRuns(storage, DEFAULT_RUNNER_LEASE_MS, now)).toEqual([]);
    storage.db.close();
  });
});

describe("manifest setup state", () => {
  it("accepts the recorded state once and refuses everything else", () => {
    const storage = openStorage(":memory:");
    const now = Date.now();
    const saved = saveGitHubAppSetupState(storage, "a".repeat(32), 60_000, now);
    expect(saved.expiresAt).toBe(new Date(now + 60_000).toISOString());
    expect(consumeGitHubAppSetupState(storage, "b".repeat(32), now)).toEqual({
      ok: false,
      reason: "state_mismatch",
    });
    expect(consumeGitHubAppSetupState(storage, "", now)).toEqual({
      ok: false,
      reason: "state_missing",
    });
    expect(consumeGitHubAppSetupState(storage, "a".repeat(32), now)).toEqual({ ok: true });
    expect(consumeGitHubAppSetupState(storage, "a".repeat(32), now)).toEqual({
      ok: false,
      reason: "no_state_recorded",
    });
    storage.db.close();
  });

  it("expires a state older than its time to live and rejects weak values", () => {
    const storage = openStorage(":memory:");
    const now = Date.now();
    saveGitHubAppSetupState(storage, "c".repeat(32), 60_000, now);
    expect(consumeGitHubAppSetupState(storage, "c".repeat(32), now + 61_000)).toEqual({
      ok: false,
      reason: "state_expired",
    });
    expect(consumeGitHubAppSetupState(storage, "c".repeat(32), now)).toEqual({
      ok: false,
      reason: "no_state_recorded",
    });
    expect(isValidSetupState("short")).toBe(false);
    expect(isValidSetupState("has spaces has spaces has sp")).toBe(false);
    expect(isValidSetupState("d".repeat(128))).toBe(true);
    storage.db.close();
  });
});

describe("setup token comparison", () => {
  it("compares in constant time and rejects empty values", () => {
    expect(tokenMatches("setup-secret", "setup-secret")).toBe(true);
    expect(tokenMatches("setup-secret", "setup-secreT")).toBe(false);
    expect(tokenMatches("setup-secret", null)).toBe(false);
    expect(tokenMatches("", "")).toBe(false);
    expect(tokenMatches("", "x")).toBe(false);
  });
});
