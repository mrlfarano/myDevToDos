import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { appendEvent, openStorage, pingStorage, tryMutateLedger } from "./index.js";

describe("storage", () => {
  it("creates the event ledger and accepts pings", () => {
    const storage = openStorage(":memory:");
    pingStorage(storage);
    const row = storage.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'event_ledger'")
      .get() as { name: string };
    expect(row.name).toBe("event_ledger");
    storage.db.close();
  });

  it("rejects updates and deletes on the event ledger", () => {
    const storage = openStorage(":memory:");
    appendEvent(storage, "stream-1", "test.created", { value: 1 });
    const result = tryMutateLedger(storage);
    expect(result.updateOk).toBe(false);
    expect(result.deleteOk).toBe(false);
    storage.db.close();
  });
});

describe("storage migrations", () => {
  it("reads a CI success stored before completion was required as unknown, and keeps a versioned one", async () => {
    // A checkout before the evidence version wrote successes without a version: after
    // the upgrade nobody can say which checks ran, so the gate must not count them.
    const root = await mkdtemp(join(tmpdir(), "mdt-storage-"));
    const path = join(root, "data.sqlite");
    try {
      const before = openStorage(path);
      before.db
        .prepare(
          `INSERT INTO gate_ci_cache (work_item_id, head_sha, status, updated_at) VALUES ('github:1', 'aaaaaaa', 'success', datetime('now'))`,
        )
        .run();
      before.db
        .prepare(
          `INSERT INTO gate_ci_cache (work_item_id, head_sha, status, evidence_version, updated_at) VALUES ('github:2', 'bbbbbbb', 'success', 2, datetime('now'))`,
        )
        .run();
      before.db.close();
      const after = openStorage(path);
      const rows = after.db
        .prepare(`SELECT work_item_id, status FROM gate_ci_cache ORDER BY work_item_id`)
        .all();
      expect(rows).toEqual([
        { work_item_id: "github:1", status: "unknown" },
        { work_item_id: "github:2", status: "success" },
      ]);
      after.db.close();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
