/**
 * T1.16 / T5.11 — measures reviewer/implementer agreement on a known defect label.
 */

export type CorpusCase = {
  id: string;
  defectType: string;
  hiddenLabel: "defective" | "clean";
  implementerAccepted: boolean;
  reviewerVerdict: "pass" | "fail";
};

export function correlatedError(caseRow: CorpusCase): boolean {
  return (
    caseRow.hiddenLabel === "defective" &&
    caseRow.implementerAccepted &&
    caseRow.reviewerVerdict === "pass"
  );
}

export function summarizeCorrelatedErrors(cases: CorpusCase[]): {
  total: number;
  correlated: number;
  byDefectType: Record<string, { total: number; correlated: number }>;
} {
  const byDefectType: Record<string, { total: number; correlated: number }> = {};
  let correlated = 0;
  for (const row of cases) {
    const bucket = byDefectType[row.defectType] ?? { total: 0, correlated: 0 };
    bucket.total += 1;
    if (correlatedError(row)) {
      correlated += 1;
      bucket.correlated += 1;
    }
    byDefectType[row.defectType] = bucket;
  }
  return { total: cases.length, correlated, byDefectType };
}
