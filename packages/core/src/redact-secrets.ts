/**
 * Token shapes that must never reach the ledger, the board or a log line (T1.8 acc #3).
 * Installation tokens: no length or alphabet is assumed. The token seen on Dec 9, 2026 had
 * 383 characters; GitHub announced a longer stateless format (about 520).
 */
const SECRET_PATTERNS: RegExp[] = [
  /ghp_[A-Za-z0-9]+/g,
  /gh[our]_[A-Za-z0-9]+/g,
  /github_pat_[A-Za-z0-9_]+/g,
  /ghs_[A-Za-z0-9_-]+/g,
  /sk-ant-[A-Za-z0-9_-]+/g,
];
/** Strip GitHub, Anthropic and remote URL tokens from any text. */
export function redactSecrets(text: string): string {
  let out = text.replace(/x-access-token:[^@\s]+@/g, "x-access-token:[redacted]@");
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, "[redacted]");
  }
  return out;
}
const MAX_DEPTH = 8;
/** Redacts every string in a nested payload: objects and arrays at any practical depth. */
export function redactEventPayload(payload: unknown, depth = 0): unknown {
  if (typeof payload === "string") return redactSecrets(payload);
  if (!payload || typeof payload !== "object") return payload;
  if (depth >= MAX_DEPTH) return "[depth limit]";
  if (Array.isArray(payload)) {
    return payload.map((value) => redactEventPayload(value, depth + 1));
  }
  const record = payload as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    out[key] = redactEventPayload(value, depth + 1);
  }
  return out;
}
