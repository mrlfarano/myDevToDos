import { buildClaudeCliArgs } from "@mydevtodos/adapters-claude";
import { describe, expect, it } from "vitest";
import { REVIEWER_DISALLOWED_TOOLS } from "./reviewer-profile.js";

describe("reviewer profile (T1.16)", () => {
  it("denies write and exec tools at the CLI layer", () => {
    const { args } = buildClaudeCliArgs({
      cwd: "/repo",
      prompt: "review",
      disallowedTools: [...REVIEWER_DISALLOWED_TOOLS],
    });
    for (const tool of REVIEWER_DISALLOWED_TOOLS) {
      expect(args).toContain(tool);
    }
  });
});
