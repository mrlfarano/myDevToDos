import { createHash, randomUUID } from "node:crypto";

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function workItemId(host: string, hostId: string): string {
  return `${host}:${hostId}`;
}

export function newRunId(): string {
  return randomUUID();
}
