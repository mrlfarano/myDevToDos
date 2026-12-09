import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time comparison of two secrets given as strings of any length. */
export function tokenMatches(expected: string, provided: string | null | undefined): boolean {
  if (typeof provided !== "string" || provided.length === 0) return false;
  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  return timingSafeEqual(digest(expected), digest(provided));
}
