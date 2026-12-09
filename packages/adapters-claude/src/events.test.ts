import { describe, expect, it } from "vitest";
import { mapStreamJsonLine, type RunEvent, segmentCharge } from "./events.js";

/** Lines recorded from claude 2.1.337 on Dec 9, 2026, shortened. */
const ASSISTANT_TOOL_USE = JSON.stringify({
  type: "assistant",
  message: {
    role: "assistant",
    content: [{ type: "tool_use", id: "toolu_1", name: "Bash", input: { command: "echo hi" } }],
  },
});
const USER_TOOL_RESULT = JSON.stringify({
  type: "user",
  message: {
    role: "user",
    content: [{ type: "tool_result", tool_use_id: "toolu_1", content: "hi" }],
  },
});
const RESULT = JSON.stringify({
  type: "result",
  subtype: "success",
  is_error: false,
  result: "done",
  num_turns: 2,
  total_cost_usd: 0.12,
  session_id: "sess-1",
});

function types(line: string): string[] {
  return mapStreamJsonLine(line).map((event) => event.type);
}

describe("segmentCharge", () => {
  it("charges the delta between resume totals", () => {
    expect(segmentCharge(0.65, 0.4)).toBeCloseTo(0.25);
    expect(segmentCharge(0.4, 0)).toBeCloseTo(0.4);
  });
});

describe("mapStreamJsonLine", () => {
  it("maps result lines to a cost event and a result event", () => {
    const events = mapStreamJsonLine(RESULT);
    expect(types(RESULT)).toEqual(["cost", "result"]);
    const cost = events[0];
    expect(cost).toMatchObject({ type: "cost", rawTotalUsd: 0.12, sessionId: "sess-1" });
    const result = events[1];
    expect(result).toMatchObject({
      type: "result",
      status: "succeeded",
      text: "done",
      numTurns: 2,
    });
  });

  it("marks error subtypes and is_error results as failed", () => {
    const maxTurns = JSON.stringify({
      type: "result",
      subtype: "error_max_turns",
      is_error: true,
      result: "hit the limit",
    });
    const [event] = mapStreamJsonLine(maxTurns) as RunEvent[];
    expect(event).toMatchObject({ type: "result", status: "failed", text: "hit the limit" });
  });

  it("maps tool calls nested in assistant messages (T1.6 run log)", () => {
    const [event] = mapStreamJsonLine(ASSISTANT_TOOL_USE) as RunEvent[];
    expect(event).toMatchObject({
      type: "tool_call",
      name: "Bash",
      summary: JSON.stringify({ command: "echo hi" }),
    });
  });

  it("maps text blocks in the same assistant message before its tool calls", () => {
    const line = JSON.stringify({
      type: "assistant",
      message: {
        content: [
          { type: "text", text: "Running it." },
          { type: "tool_use", name: "Read", input: { file_path: "/x" } },
        ],
      },
    });
    expect(types(line)).toEqual(["message", "tool_call"]);
  });

  it("maps tool results from user messages", () => {
    const [event] = mapStreamJsonLine(USER_TOOL_RESULT) as RunEvent[];
    expect(event).toMatchObject({ type: "tool_result", isError: false, summary: "hi" });
  });

  it("keeps summaries short and ignores system lines and non-JSON", () => {
    const long = JSON.stringify({
      type: "assistant",
      message: {
        content: [{ type: "tool_use", name: "Write", input: { content: "x".repeat(5000) } }],
      },
    });
    const [event] = mapStreamJsonLine(long) as RunEvent[];
    expect((event as { summary: string }).summary.length).toBe(500);
    expect(mapStreamJsonLine('{"type":"system","subtype":"init","session_id":"s"}')).toEqual([]);
    expect(mapStreamJsonLine("not json")).toEqual([]);
  });
});
