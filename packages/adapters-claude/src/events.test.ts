import { describe, expect, it } from "vitest";
import { mapStreamJsonLine, segmentCharge } from "./events.js";

describe("segmentCharge", () => {
  it("charges the delta between resume totals", () => {
    expect(segmentCharge(0.65, 0.4)).toBeCloseTo(0.25);
    expect(segmentCharge(0.4, 0)).toBeCloseTo(0.4);
  });
});

describe("mapStreamJsonLine", () => {
  it("maps result lines", () => {
    const event = mapStreamJsonLine(
      JSON.stringify({ type: "result", is_error: false, result: "done" }),
    );
    expect(event?.type).toBe("result");
  });
});
