import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runClaudeHeadless } from "./run.js";

describe("a process that cannot start", () => {
  it("fails the run with the reason, instead of crashing the runner", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "mdt-noclaude-"));
    const result = await runClaudeHeadless({
      cwd,
      prompt: "hello",
      claudeBin: join(cwd, "no-such-dir", "claude"),
    });
    expect(result.status).toBe("failed");
    expect(result.exitCode).toBeNull();
    expect(result.error).toContain("the agent process did not start");
    expect(result.error).toContain("no-such-dir");
    expect(result.events).toEqual([]);
  });
});
