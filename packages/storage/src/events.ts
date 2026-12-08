import type { Storage } from "./index.js";

export type LedgerEvent = {
  id: number;
  streamId: string;
  eventType: string;
  payload: unknown;
  createdAt: string;
};

export function appendEvent(
  storage: Storage,
  streamId: string,
  eventType: string,
  payload: unknown,
  createdAt = new Date().toISOString(),
): LedgerEvent {
  const payloadJson = JSON.stringify(payload);
  const result = storage.db
    .prepare(
      `INSERT INTO event_ledger (stream_id, event_type, payload, created_at)
       VALUES (?, ?, ?, ?) RETURNING id`,
    )
    .get(streamId, eventType, payloadJson, createdAt) as { id: number };
  return {
    id: result.id,
    streamId,
    eventType,
    payload,
    createdAt,
  };
}

export function listEvents(storage: Storage, streamId: string): LedgerEvent[] {
  const rows = storage.db
    .prepare(
      `SELECT id, stream_id, event_type, payload, created_at
       FROM event_ledger WHERE stream_id = ? ORDER BY id ASC`,
    )
    .all(streamId) as {
    id: number;
    stream_id: string;
    event_type: string;
    payload: string;
    created_at: string;
  }[];
  return rows.map((row) => ({
    id: row.id,
    streamId: row.stream_id,
    eventType: row.event_type,
    payload: JSON.parse(row.payload) as unknown,
    createdAt: row.created_at,
  }));
}

/** Attempts update/delete; used only in tests to prove immutability is enforced by API absence. */
export function tryMutateLedger(storage: Storage): { updateOk: boolean; deleteOk: boolean } {
  let updateOk = false;
  let deleteOk = false;
  try {
    storage.db.prepare("UPDATE event_ledger SET payload = ? WHERE id = 1").run('"tampered"');
    updateOk = true;
  } catch {
    updateOk = false;
  }
  try {
    storage.db.prepare("DELETE FROM event_ledger WHERE id = 1").run();
    deleteOk = true;
  } catch {
    deleteOk = false;
  }
  return { updateOk, deleteOk };
}
