import { createHash, randomUUID } from "node:crypto";

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** The criteria a maintainer authorizes an agent to work for: title and body together. */
export function criteriaDigest(title: string, body: string): string {
  return sha256(`${title}\n\n${body}`);
}

export function workItemId(host: string, hostId: string): string {
  return `${host}:${hostId}`;
}

export function newRunId(): string {
  return randomUUID();
}
