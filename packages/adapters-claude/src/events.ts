/** Normalized run events mapped from Claude Code stream-json lines. */

export type RunEvent =
  | { type: "message"; role: "assistant" | "user"; text: string }
  | { type: "tool_call"; name: string; summary: string }
  | { type: "cost"; rawTotalUsd: number; sessionId: string | null }
  | { type: "result"; status: "succeeded" | "failed"; text: string };

export function mapStreamJsonLine(line: string): RunEvent | null {
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (payload.type === "result") {
    const isError = payload.is_error === true;
    return {
      type: "result",
      status: isError ? "failed" : "succeeded",
      text: String(payload.result ?? ""),
    };
  }
  if (payload.type === "assistant" && payload.message && typeof payload.message === "object") {
    const message = payload.message as { content?: { type: string; text?: string }[] };
    const text = (message.content ?? [])
      .filter((part) => part.type === "text")
      .map((part) => part.text ?? "")
      .join("");
    if (text) return { type: "message", role: "assistant", text };
  }
  if (payload.type === "tool_use" || payload.type === "tool_call") {
    return {
      type: "tool_call",
      name: String(payload.name ?? "unknown"),
      summary: JSON.stringify(payload.input ?? payload).slice(0, 500),
    };
  }
  if (payload.type === "result" || payload.subtype === "success") {
    const total = typeof payload.total_cost_usd === "number" ? payload.total_cost_usd : null;
    if (total !== null) {
      return {
        type: "cost",
        rawTotalUsd: total,
        sessionId: typeof payload.session_id === "string" ? payload.session_id : null,
      };
    }
  }
  if (typeof payload.total_cost_usd === "number" && payload.type === "result") {
    return {
      type: "cost",
      rawTotalUsd: payload.total_cost_usd,
      sessionId: typeof payload.session_id === "string" ? payload.session_id : null,
    };
  }
  return null;
}

export function segmentCharge(rawTotal: number, previousRawTotal: number): number {
  return Math.max(0, rawTotal - previousRawTotal);
}
