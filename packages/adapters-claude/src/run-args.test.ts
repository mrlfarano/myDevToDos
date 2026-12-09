import { afterEach, describe, expect, it } from "vitest";
import { buildClaudeCliArgs, DEFAULT_MAX_BUDGET_USD, resolveMaxBudgetUsd } from "./run.js";

afterEach(() => {
  delete process.env.MDT_MAX_BUDGET_USD;
});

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

  it("always passes a spending cap (threat model: spending caps)", () => {
    const { args } = buildClaudeCliArgs({ cwd: "/tmp", prompt: "hi" });
    const index = args.indexOf("--max-budget-usd");
    expect(index).toBeGreaterThan(-1);
    expect(args[index + 1]).toBe(String(DEFAULT_MAX_BUDGET_USD));
  });

  it("takes the cap from the option, then the environment", () => {
    expect(resolveMaxBudgetUsd(0.5)).toBe(0.5);
    process.env.MDT_MAX_BUDGET_USD = "3.5";
    expect(resolveMaxBudgetUsd(undefined)).toBe(3.5);
    expect(resolveMaxBudgetUsd(Number.NaN)).toBe(3.5);
    process.env.MDT_MAX_BUDGET_USD = "0";
    expect(resolveMaxBudgetUsd(undefined)).toBe(DEFAULT_MAX_BUDGET_USD);
    const { args } = buildClaudeCliArgs({ cwd: "/tmp", prompt: "hi", maxBudgetUsd: 1.5 });
    expect(args[args.indexOf("--max-budget-usd") + 1]).toBe("1.5");
  });
});
