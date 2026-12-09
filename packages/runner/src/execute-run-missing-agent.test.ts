import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, it } from "vitest";
import { executeRun } from "./execute-run.js";

// The real adapter, and a PATH that holds git but no agent executable: the run fails
// with the reason on record instead of taking the runner down.
const execFileAsync = promisify(execFile);
const roots: string[] = [];

afterEach(async () => {
  delete process.env.MDT_REPO_ROOT;
  delete process.env.MDT_PUBLISH_MODE;
  delete process.env.GITHUB_OWNER;
  delete process.env.GITHUB_REPO;
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

it("fails the run, with the reason on record, when the agent executable is missing", async () => {
  const root = await mkdtemp(join(tmpdir(), "mdt-missing-agent-"));
  roots.push(root);
  const repo = join(root, "repo");
  await mkdir(repo);
  await execFileAsync("git", ["init", "-q", "-b", "main"], { cwd: repo });
  await writeFile(join(repo, "a.txt"), "a");
  await execFileAsync("git", ["add", "a.txt"], { cwd: repo });
  await execFileAsync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "init"],
    { cwd: repo },
  );
  process.env.MDT_REPO_ROOT = repo;
  // A PATH with git only.
  const bin = join(root, "bin");
  await mkdir(bin);
  const { stdout: gitPath } = await execFileAsync("which", ["git"]);
  await symlink(gitPath.trim(), join(bin, "git"));
  await chmod(bin, 0o755);
  const savedPath = process.env.PATH;
  process.env.PATH = bin;

  const result = await executeRun(
    {
      runId: "run-89000000",
      workItemId: "github:13",
      stageKey: "build",
      role: "implementer",
      host: "github",
      hostId: "13",
      title: "Add the answer",
      body: "1. Exports the answer.",
      criteriaSha256: "c".repeat(64),
      candidate: null,
    },
    "runner-token",
  );
  process.env.PATH = savedPath;

  expect(result.status).toBe("failed");
  expect(result.sessionId).toBeNull();
  // Nothing was written, so the worktree went; the run record says why the run failed.
  expect(result.events.filter((event) => event.eventType === "error")).toHaveLength(1);
  const missing = result.events.find(
    (event) => (event.payload as { reason?: string }).reason === "agent_process_not_started",
  );
  expect((missing?.payload as { message?: string } | undefined)?.message).toContain(
    "the agent process did not start",
  );
  expect((missing?.payload as { message?: string } | undefined)?.message).toContain("ENOENT");
  expect(existsSync(result.workspacePath ?? join(root, "none"))).toBe(false);
});
