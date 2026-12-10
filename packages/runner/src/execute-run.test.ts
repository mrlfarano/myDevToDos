import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { executeRun } from "./execute-run.js";

const execFileAsync = promisify(execFile);

beforeEach(() => {
  // A closed port: the installation token request fails at once instead of reaching a
  // control plane that may be running on the developer's machine.
  process.env.MDT_CONTROL_PLANE_URL = "http://127.0.0.1:9";
});

afterEach(() => {
  delete process.env.MDT_REPO_ROOT;
  delete process.env.MDT_CONTROL_PLANE_URL;
});

describe("executeRun reviewer path", () => {
  it("fails closed, without a verdict, when the candidate cannot be compared to its base", async () => {
    const root = await mkdtemp(join(tmpdir(), "mdt-exec-"));
    const repo = join(root, "repo");
    process.env.MDT_REPO_ROOT = repo;
    await execFileAsync("git", ["init", "-q", "-b", "main"], { cwd: root });
    await writeFile(join(root, "a.txt"), "a");
    await execFileAsync("git", ["add", "a.txt"], { cwd: root });
    await execFileAsync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "init"],
      { cwd: root },
    );
    const { stdout } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: root });

    const result = await executeRun(
      {
        runId: "run-70000000",
        workItemId: "github:7",
        stageKey: "verify",
        role: "reviewer",
        host: "github",
        hostId: "7",
        title: "Add export",
        body: "1. Exports invoices.",
        criteriaSha256: "c".repeat(64),
        candidate: {
          headSha: stdout.trim(),
          pullRequestNumber: 7,
          pullRequestUrl: "https://github.com/org/repo/pull/7",
          branch: "mdt/7/run",
          base: "main",
        },
      },
      "runner-token",
    );

    expect(result.status).toBe("failed");
    expect(result.blockedReason).toBe("candidate_unavailable");
    expect(result.verdict).toBeUndefined();
    expect(result.headSha).toBe(stdout.trim());
    expect(result.events.some((event) => event.eventType === "error")).toBe(true);
    await rm(root, { recursive: true, force: true });
  });

  it("refuses a reviewer run handed out without a candidate commit", async () => {
    const result = await executeRun(
      {
        runId: "run-70000001",
        workItemId: "github:8",
        stageKey: "verify",
        role: "reviewer",
        host: "github",
        hostId: "8",
        title: "Anything",
        body: "Criteria",
        criteriaSha256: "c".repeat(64),
        candidate: null,
      },
      "runner-token",
    );
    expect(result.status).toBe("failed");
    expect(result.blockedReason).toBe("no_candidate_commit");
    expect(result.verdict).toBeUndefined();
  });
});
