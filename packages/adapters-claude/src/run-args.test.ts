import { describe, expect, it } from "vitest";
import { buildClaudeCliArgs } from "./run.js";

describe("buildClaudeCliArgs", () => {
  it("defaults to denying web tools", () => {
    const { args } = buildClaudeCliArgs({ cwd: "/tmp", prompt: "hi" });
    expect(args).toContain("WebFetch");
    expect(args).toContain("WebSearch");
  });

  it("supports reviewer read-only denial set", () => {
    const { args } = buildClaudeCliArgs({
      cwd: "/tmp",
      prompt: "review",
      disallowedTools: ["Bash", "Write", "Edit", "WebFetch", "WebSearch"],
    });
    for (const tool of ["Bash", "Write", "Edit", "WebFetch", "WebSearch"]) {
      expect(args).toContain(tool);
    }
  });
});
