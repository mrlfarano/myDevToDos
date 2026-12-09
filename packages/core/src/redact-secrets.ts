/** Strip GitHub and remote URL tokens before persisting run events (T1.8 acc #3). */
export function redactSecrets(text: string): string {
  return (
    text
      .replace(/ghp_[A-Za-z0-9]+/g, "[redacted]")
      .replace(/github_pat_[A-Za-z0-9_]+/g, "[redacted]")
      // Installation tokens: no length or alphabet is assumed. The token seen on Dec 9, 2026 had
      // 383 characters; GitHub announced a longer stateless format (about 520).
      .replace(/ghs_[A-Za-z0-9_-]+/g, "[redacted]")
      .replace(/x-access-token:[^@\s]+@/g, "x-access-token:[redacted]@")
  );
}

export function redactEventPayload(payload: unknown): unknown {
  if (typeof payload === "string") return redactSecrets(payload);
  if (!payload || typeof payload !== "object") return payload;
  const record = payload as Record<string, unknown>;
  const out: Record<string, unknown> = { ...record };
  for (const [key, value] of Object.entries(out)) {
    if (typeof value === "string") {
      out[key] = redactSecrets(value);
    }
  }
  return out;
}
