import { describe, expect, it } from "vitest";
import { parsePipelineYaml } from "./index.js";

describe("parsePipelineYaml", () => {
  it("accepts a minimal v0 pipeline", () => {
    const result = parsePipelineYaml(`
version: 0
stages:
  - name: Build
    kind: agent
    role: implementer
roles:
  implementer:
    runtime: claude-code
`);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.pipeline.stages).toHaveLength(1);
    }
  });

  it("returns a line number for YAML syntax errors", () => {
    const result = parsePipelineYaml('version: 0\nstages:\n  - name: "unclosed\n');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.line).toBeTypeOf("number");
    }
  });
});
