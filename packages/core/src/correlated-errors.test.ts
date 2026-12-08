import { describe, expect, it } from "vitest";
import { summarizeCorrelatedErrors } from "./correlated-errors.js";

/** Minimal T1.12-style slice for T1.16 acceptance #3 until the full corpus lands. */
const SLICE = [
  {
    id: "c1",
    defectType: "missing-test",
    hiddenLabel: "defective" as const,
    implementerAccepted: true,
    reviewerVerdict: "pass" as const,
  },
  {
    id: "c2",
    defectType: "missing-test",
    hiddenLabel: "defective" as const,
    implementerAccepted: false,
    reviewerVerdict: "fail" as const,
  },
  {
    id: "c3",
    defectType: "logic-bug",
    hiddenLabel: "clean" as const,
    implementerAccepted: true,
    reviewerVerdict: "pass" as const,
  },
];

describe("T1.16 correlated errors", () => {
  it("reports how often reviewer and implementer share a missed defect", () => {
    const report = summarizeCorrelatedErrors(SLICE);
    expect(report.total).toBe(3);
    expect(report.correlated).toBe(1);
    expect(report.byDefectType["missing-test"]?.correlated).toBe(1);
  });
});
