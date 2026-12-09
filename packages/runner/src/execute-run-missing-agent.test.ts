import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, it } from "vitest";
import { executeRun } from "./execute-run.js";

// The real adapter, and a PATH that holds git but no agent executable: the run fails
// with the reason on record instead of taking the runner down, on both paths.
const execFileAsync = promisify(execFile);
const roots: string[] = [];

afterEach(async () => {
  delete process.env.MDT_REPO_ROOT;
  delete process.env.MDT_CONTROL_PLANE_URL;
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

it("records why a reviewer run failed to start, after the candidate was checked out", async () => {
  const root = await mkdtemp(join(tmpdir(), "mdt-missing-reviewer-"));
  roots.push(root);
  const repo = join(root, "repo");
  await mkdir(repo);
  await execFileAsync("git", ["init", "-q", "-b", "main"], { cwd: repo });
  await writeFile(join(repo, "a.txt"), "a");
  await execFileAsync("git", ["add", "a.txt"], { cwd: repo });
  const who = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
  await execFileAsync("git", [...who, "commit", "-q", "-m", "init"], { cwd: repo });
  await execFileAsync("git", ["checkout", "-q", "-b", "feature"], { cwd: repo });
  await writeFile(join(repo, "a.txt"), "changed");
  await execFileAsync("git", [...who, "commit", "-q", "-am", "feature"], { cwd: repo });
  const { stdout: head } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: repo });
  // The repository is its own origin: a repository on this machine.
  await execFileAsync("git", ["remote", "add", "origin", repo], { cwd: repo });
  process.env.MDT_REPO_ROOT = repo;
  // No control plane answers here: the candidate is read without a token.
  process.env.MDT_CONTROL_PLANE_URL = "http://127.0.0.1:9";
  const bin = join(root, "bin");
  await mkdir(bin);
  // git and chmod, as the review needs; no agent executable.
  for (const tool of ["git", "chmod"]) {
    const { stdout: toolPath } = await execFileAsync("which", [tool]);
    await symlink(toolPath.trim(), join(bin, tool));
  }
  const savedPath = process.env.PATH;
  process.env.PATH = bin;

  const result = await executeRun(
    {
      runId: "run-89500000",
      workItemId: "github:14",
      stageKey: "verify",
      role: "reviewer",
      host: "github",
      hostId: "14",
      title: "Add the answer",
      body: "1. Exports the answer.",
      criteriaSha256: "c".repeat(64),
      candidate: {
        headSha: head.trim(),
        pullRequestNumber: null,
        pullRequestUrl: null,
        branch: "feature",
        base: "main",
      },
    },
    "runner-token",
  );
  process.env.PATH = savedPath;

  expect(result.status).toBe("failed");
  expect(result.verdict).toBeUndefined();
  expect(result.events.find((event) => event.eventType === "candidate.checked_out")).toBeDefined();
  const missing = result.events.find(
    (event) => (event.payload as { reason?: string }).reason === "agent_process_not_started",
  );
  expect((missing?.payload as { message?: string } | undefined)?.message).toContain(
    "the agent process did not start",
  );
  expect((missing?.payload as { message?: string } | undefined)?.message).toContain("ENOENT");
});
