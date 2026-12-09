import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The agent session is replaced: it writes one file when told to, and nothing otherwise.
const session = vi.hoisted(() => ({ writes: false }));
vi.mock("@mydevtodos/adapters-claude", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@mydevtodos/adapters-claude")>();
  return {
    ...actual,
    runClaudeHeadless: async (options: { cwd: string }) => {
      if (session.writes) {
        await writeFile(join(options.cwd, "answer.ts"), "export const answer = 42;\n");
      }
      return {
        events: [],
        exitCode: 0,
        sessionId: "session-1",
        rawTotalCostUsd: 0,
        chargedCostUsd: 0,
        status: "succeeded",
      };
    },
  };
});

const removed = vi.hoisted(() => [] as string[]);
vi.mock("./workspace.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./workspace.js")>();
  return {
    ...actual,
    removeWorkspace: async (workspacePath: string, repoRoot: string, branch: string) => {
      removed.push(workspacePath);
      await actual.removeWorkspace(workspacePath, repoRoot, branch);
    },
  };
});

import { executeRun } from "./execute-run.js";

const execFileAsync = promisify(execFile);
const roots: string[] = [];

beforeEach(() => {
  process.env.MDT_CONTROL_PLANE_URL = "http://127.0.0.1:9";
  delete process.env.GITHUB_OWNER;
  delete process.env.GITHUB_REPO;
});

afterEach(async () => {
  delete process.env.MDT_REPO_ROOT;
  delete process.env.MDT_CONTROL_PLANE_URL;
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function makeRepo(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "mdt-exec-impl-"));
  roots.push(root);
  const repo = root;
  await execFileAsync("git", ["init", "-q", "-b", "main"], { cwd: repo });
  await writeFile(join(root, "a.txt"), "a");
  await execFileAsync("git", ["add", "a.txt"], { cwd: root });
  await execFileAsync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "init"],
    { cwd: root },
  );
  return repo;
}

const assignment = (runId: string) => ({
  runId,
  workItemId: "github:12",
  stageKey: "build",
  role: "implementer" as const,
  host: "github",
  hostId: "12",
  title: "Add the answer",
  body: "1. Exports the answer.",
  criteriaSha256: "c".repeat(64),
  candidate: null,
});

it("keeps the agent's work unpublished when the runner cannot publish it", async () => {
  session.writes = true;
  removed.length = 0;
  process.env.MDT_REPO_ROOT = await makeRepo();

  const result = await executeRun(assignment("run-81000000"), "runner-token");

  expect(result.status).toBe("failed");
  expect(result.blockedReason).toBe("publish_not_configured");
  expect(result.workspacePath).not.toBeNull();
  expect(existsSync(result.workspacePath ?? "")).toBe(true);
  expect(existsSync(join(dirname(result.workspacePath ?? ""), "keep"))).toBe(true);
  const error = result.events.find((event) => event.eventType === "error");
  expect(error?.payload).toMatchObject({ reason: "publish_not_configured", workspaceKept: true });
  // Nothing was removed: the work waits for a person.
  expect(removed).toEqual([]);
});

it("removes the worktree when the agent produced nothing on top of its starting commit", async () => {
  session.writes = false;
  removed.length = 0;
  process.env.MDT_REPO_ROOT = await makeRepo();

  const result = await executeRun(assignment("run-82000000"), "runner-token");

  expect(result.status).toBe("failed");
  expect(result.blockedReason).toBe("publish_not_configured");
  expect(result.workspacePath).toBeNull();
  expect(removed).toHaveLength(1);
  expect(existsSync(removed[0] ?? "")).toBe(false);
});
