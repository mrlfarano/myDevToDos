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
