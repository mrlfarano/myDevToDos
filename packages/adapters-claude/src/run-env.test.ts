import { type ChildProcess, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";

const spawnMock = vi.mocked(spawn);

vi.mock("node:child_process", () => ({ spawn: vi.fn() }));

const { runClaudeHeadless } = await import("./run.js");

afterEach(() => {
  spawnMock.mockReset();
  delete process.env.GITHUB_APP_PRIVATE_KEY;
  delete process.env.MDT_RUNNER_SETUP_TOKEN;
});

function fakeChild(): ChildProcess {
  const child = new EventEmitter() as unknown as ChildProcess;
  const stdout = new PassThrough();
  child.stdout = stdout;
  child.stderr = new PassThrough();
  process.nextTick(() => {
    stdout.write(
      `${JSON.stringify({
        type: "result",
        subtype: "success",
        is_error: false,
        result: "done",
        total_cost_usd: 0.01,
        session_id: "session-1",
      })}\n`,
    );
    stdout.end();
  });
  // The close event follows the stream's end, as it does for a real process.
  setTimeout(() => child.emit("close", 0), 20);
  return child;
}

describe("runClaudeHeadless environment", () => {
  it("hands the agent process exactly the environment it was given", async () => {
    process.env.GITHUB_APP_PRIVATE_KEY = "not-for-the-agent";
    process.env.MDT_RUNNER_SETUP_TOKEN = "not-for-the-agent";
    spawnMock.mockReturnValue(fakeChild());

    await runClaudeHeadless({
      cwd: "/tmp",
      prompt: "hi",
      env: { PATH: "/usr/bin", CI: "1", ANTHROPIC_API_KEY: "k" },
    });

    expect(spawnMock).toHaveBeenCalledTimes(1);
    const env = spawnMock.mock.calls[0]?.[2]?.env as Record<string, string>;
    expect(env).toEqual({ PATH: "/usr/bin", CI: "1", ANTHROPIC_API_KEY: "k" });
    expect(JSON.stringify(env)).not.toContain("not-for-the-agent");
  });

  it("inherits the parent environment only when no environment is given", async () => {
    process.env.MDT_TEST_INHERITED = "yes";
    spawnMock.mockReturnValue(fakeChild());

    await runClaudeHeadless({ cwd: "/tmp", prompt: "hi" });

    const env = spawnMock.mock.calls[0]?.[2]?.env as Record<string, string>;
    expect(env.MDT_TEST_INHERITED).toBe("yes");
    expect(env.CI).toBe("1");
    delete process.env.MDT_TEST_INHERITED;
  });
});
