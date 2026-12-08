import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS } from "./schema.js";

export type Storage = {
  db: DatabaseSync;
  path: string;
};

export type { LedgerEvent } from "./events.js";
export { appendEvent, listEvents, tryMutateLedger } from "./events.js";

/** Opens SQLite and applies schema migrations. */
export function openStorage(databasePath: string): Storage {
  if (databasePath !== ":memory:") {
    mkdirSync(dirname(databasePath), { recursive: true });
  }
  const db = new DatabaseSync(databasePath);
  for (const ddl of MIGRATIONS) {
    try {
      db.exec(ddl);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes("duplicate column name")) {
        throw error;
      }
    }
  }
  return { db, path: databasePath };
}

export function pingStorage(storage: Storage): void {
  storage.db.prepare("SELECT 1 AS ok").get();
}
