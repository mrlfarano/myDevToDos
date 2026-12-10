/** Normalized run events mapped from Claude Code stream-json lines. */

export type RunEvent =
  | { type: "message"; role: "assistant" | "user"; text: string }
  | { type: "tool_call"; name: string; summary: string }
  | { type: "tool_result"; summary: string; isError: boolean }
  | { type: "cost"; rawTotalUsd: number; sessionId: string | null }
  | { type: "result"; status: "succeeded" | "failed"; text: string; numTurns: number | null };

/** Input and result summaries are stored in the run log; keep them short. */
export const SUMMARY_LIMIT = 500;

type ContentPart = Record<string, unknown>;

function summarize(value: unknown): string {
  if (typeof value === "string") return value.slice(0, SUMMARY_LIMIT);
  return JSON.stringify(value ?? "").slice(0, SUMMARY_LIMIT);
}

/**
 * Maps one stream-json line to zero or more events.
 *
 * Shape observed on Dec 9, 2026 with claude 2.1.337 (`--verbose --output-format
 * stream-json`): tool calls arrive as `content[].type === "tool_use"` blocks inside
 * `assistant` messages, tool results as `content[].type === "tool_result"` blocks
 * inside `user` messages, and the final `result` line carries `subtype`, `is_error`,
 * `num_turns`, `total_cost_usd` and `session_id`.
 */
export function mapStreamJsonLine(line: string): RunEvent[] {
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return [];
  }
  const events: RunEvent[] = [];

  if (payload.type === "result") {
    if (typeof payload.total_cost_usd === "number") {
      events.push({
        type: "cost",
        rawTotalUsd: payload.total_cost_usd,
        sessionId: typeof payload.session_id === "string" ? payload.session_id : null,
      });
    }
    const subtype = typeof payload.subtype === "string" ? payload.subtype : null;
    const failed =
      payload.is_error === true || (subtype !== null && subtype !== "success" && subtype !== "");
    events.push({
      type: "result",
      status: failed ? "failed" : "succeeded",
      text: String(payload.result ?? ""),
      numTurns: typeof payload.num_turns === "number" ? payload.num_turns : null,
    });
    return events;
  }

  const message = payload.message;
  if (typeof message !== "object" || message === null) return events;
  const content = (message as { content?: unknown }).content;
  if (!Array.isArray(content)) return events;
  const parts = content as ContentPart[];

  if (payload.type === "assistant") {
    const text = parts
      .filter((part) => part.type === "text")
      .map((part) => String(part.text ?? ""))
      .join("");
    if (text) events.push({ type: "message", role: "assistant", text });
    for (const part of parts) {
      if (part.type !== "tool_use") continue;
      events.push({
        type: "tool_call",
        name: String(part.name ?? "unknown"),
        summary: summarize(part.input ?? {}),
      });
    }
    return events;
  }

  if (payload.type === "user") {
    for (const part of parts) {
      if (part.type !== "tool_result") continue;
      events.push({
        type: "tool_result",
        isError: part.is_error === true,
        summary: summarize(part.content ?? ""),
      });
    }
  }
  return events;
}

export function segmentCharge(rawTotal: number, previousRawTotal: number): number {
  return Math.max(0, rawTotal - previousRawTotal);
}
