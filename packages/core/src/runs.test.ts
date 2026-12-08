import { openStorage } from "@mydevtodos/storage";
import { describe, expect, it } from "vitest";
import { recordRunSegments } from "./runs.js";

describe("recordRunSegments", () => {
  it("stores charged deltas per cost event", () => {
    const storage = openStorage(":memory:");
    storage.db
      .prepare(
        `INSERT INTO runs (id, work_item_id, stage_key, stage_entry_key, role, status, created_at, updated_at)
         VALUES ('run-1', 'github:1', 'build', 'e', 'implementer', 'running', datetime('now'), datetime('now'))`,
      )
      .run();
    recordRunSegments(
      storage,
      "run-1",
      [
        { eventType: "cost", payload: { rawTotalUsd: 0.4, sessionId: "s1" } },
        { eventType: "cost", payload: { rawTotalUsd: 0.65, sessionId: "s1" } },
      ],
      "s1",
    );
    const rows = storage.db
      .prepare(
        `SELECT segment_index, charged_cost_usd FROM run_segments WHERE run_id = 'run-1' ORDER BY segment_index`,
      )
      .all() as { segment_index: number; charged_cost_usd: number }[];
    expect(rows).toHaveLength(2);
    expect(rows[0]?.charged_cost_usd).toBeCloseTo(0.4);
    expect(rows[1]?.charged_cost_usd).toBeCloseTo(0.25);
    storage.db.close();
  });
});
