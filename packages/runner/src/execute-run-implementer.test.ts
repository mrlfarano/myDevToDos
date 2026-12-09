import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The agent session is replaced: it writes one file when told to, commits runner
// configuration as an agent might, or nothing at all.
const session = vi.hoisted(() => ({
  writes: false,
  commitsOverlay: false,
  keepFails: false,
  throws: false,
  writesIgnored: false,
  writesNotes: false,
}));
// Publication itself is replaced: the runner's commit is pushed by a stand-in that
// reports the pull request, so no network is involved.
const published = vi.hoisted(() => [] as { headSha: string }[]);
vi.mock("./github-publish.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./github-publish.js")>();
  return {
    ...actual,
    pushBranchAndOpenDraftPr: async (params: { repoRoot: string }) => {
      const { stdout } = await promisify(execFile)("git", ["rev-parse", "HEAD"], {
        cwd: params.repoRoot,
      });
      const headSha = stdout.trim();
      published.push({ headSha });
      return { url: "https://github.com/org/repo/pull/7", number: 7, headSha, base: "main" };
    },
  };
});
vi.mock("@mydevtodos/adapters-claude", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@mydevtodos/adapters-claude")>();
  return {
    ...actual,
    runClaudeHeadless: async (options: { cwd: string }) => {
      if (session.writes) {
        await writeFile(join(options.cwd, "answer.ts"), "export const answer = 42;\n");
      }
      if (session.commitsOverlay) {
        await writeFile(join(options.cwd, ".claude", "settings.json"), "{}");
        const git = promisify(execFile);
        const agent = ["-c", "user.name=agent", "-c", "user.email=agent@example.com"];
        await git("git", [...agent, "add", "-A"], { cwd: options.cwd });
        await git("git", [...agent, "commit", "-q", "-m", "agent"], { cwd: options.cwd });
      }
      if (session.writesIgnored) {
        // A draft where the repository ignores everything (its data directory).
        await mkdir(join(options.cwd, "data"), { recursive: true });
        await writeFile(join(options.cwd, "data", "acceptance-draft.md"), "what I checked\n");
      }
      if (session.writesNotes) {
        await mkdir(join(options.cwd, ".agents"), { recursive: true });
        await writeFile(join(options.cwd, ".agents", "review-notes.md"), "notes\n");
      }
      if (session.throws) throw new Error("claude: command not found");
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
    keepWorkspace: async (workspacePath: string, reason: string) => {
      if (session.keepFails) throw new Error("EACCES: permission denied, open 'keep'");
      return actual.keepWorkspace(workspacePath, reason);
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
  delete process.env.MDT_PUBLISH_MODE;
  session.writes = false;
  session.commitsOverlay = false;
  session.keepFails = false;
  session.throws = false;
  session.writesIgnored = false;
  session.writesNotes = false;
  published.length = 0;
});

afterEach(async () => {
  delete process.env.MDT_REPO_ROOT;
  delete process.env.MDT_CONTROL_PLANE_URL;
  delete process.env.MDT_PUBLISH_MODE;
  delete process.env.GITHUB_OWNER;
  delete process.env.GITHUB_REPO;
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function makeRepo(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "mdt-exec-impl-"));
  roots.push(root);
  const repo = root;
  await execFileAsync("git", ["init", "-q", "-b", "main"], { cwd: repo });
  await writeFile(join(root, "a.txt"), "a");
  // The rules of the project repository: its data directory and build output are ignored.
  await writeFile(join(root, ".gitignore"), "data/\nnode_modules/\ndist/\n");
  await execFileAsync("git", ["add", ".gitignore"], { cwd: root });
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

it("keeps a file the repository ignores when the session fails after writing it", async () => {
  // A rule of .gitignore is not consent to delete what an agent wrote.
  session.writesIgnored = true;
  session.throws = true;
  removed.length = 0;
  process.env.MDT_REPO_ROOT = await makeRepo();

  const result = await executeRun(assignment("run-84000000"), "runner-token");

  expect(result.status).toBe("failed");
  expect(result.workspacePath).not.toBeNull();
  expect(existsSync(join(result.workspacePath ?? "", "data", "acceptance-draft.md"))).toBe(true);
  expect(result.events.find((event) => event.eventType === "error")?.payload).toMatchObject({
    reason: "agent_session_error",
    workspaceKept: true,
  });
  expect(existsSync(join(dirname(result.workspacePath ?? ""), "keep"))).toBe(true);
  expect(removed).toEqual([]);
});

it("keeps the files that are not part of the published candidate", async () => {
  session.writes = true;
  session.writesNotes = true;
  removed.length = 0;
  process.env.MDT_REPO_ROOT = await makeRepo();
  process.env.GITHUB_OWNER = "org";
  process.env.GITHUB_REPO = "repo";
  // A control plane that issues a token for this run.
  const controlPlane = createServer((request, response) => {
    if (request.url?.startsWith("/api/v1/github/installation-token")) {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ token: "installation-token" }));
      return;
    }
    response.statusCode = 404;
    response.end("{}");
  });
  await new Promise<void>((resolve) => controlPlane.listen(0, "127.0.0.1", resolve));
  const { port } = controlPlane.address() as { port: number };
  process.env.MDT_CONTROL_PLANE_URL = `http://127.0.0.1:${port}`;
  try {
    const result = await executeRun(assignment("run-85000000"), "runner-token");

    expect(published).toHaveLength(1);
    expect(result.status).toBe("succeeded");
    expect(result.pullRequest?.number).toBe(7);
    // The candidate carries the committed answer, not the note; the note is still there.
    expect(result.workspacePath).not.toBeNull();
    expect(existsSync(join(result.workspacePath ?? "", "answer.ts"))).toBe(true);
    expect(existsSync(join(result.workspacePath ?? "", ".agents", "review-notes.md"))).toBe(true);
    expect(existsSync(join(dirname(result.workspacePath ?? ""), "keep"))).toBe(true);
    expect(removed).toEqual([]);
    const left = result.events.find((event) => event.eventType === "candidate.files_left");
    expect(left?.payload).toMatchObject({ files: [".agents/review-notes.md"] });
  } finally {
    controlPlane.close();
  }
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

it("does not publish a candidate that carries committed runner configuration", async () => {
  session.writes = true;
  session.commitsOverlay = true;
  removed.length = 0;
  process.env.MDT_REPO_ROOT = await makeRepo();
  process.env.GITHUB_OWNER = "org";
  process.env.GITHUB_REPO = "repo";

  const result = await executeRun(assignment("run-83000000"), "runner-token");

  expect(result.status).toBe("failed");
  expect(result.blockedReason).toBe("overlay_committed");
  expect(result.pullRequest).toBeUndefined();
  expect(result.workspacePath).not.toBeNull();
  expect(existsSync(join(dirname(result.workspacePath ?? ""), "keep"))).toBe(true);
  expect(removed).toEqual([]);
  const error = result.events.find((event) => event.eventType === "error");
  expect(error?.payload).toMatchObject({ reason: "overlay_committed", workspaceKept: true });
});

it("fails the run, and keeps the work, when the control plane issues no token", async () => {
  session.writes = true;
  removed.length = 0;
  process.env.MDT_REPO_ROOT = await makeRepo();
  process.env.GITHUB_OWNER = "org";
  process.env.GITHUB_REPO = "repo";
  // Nothing listens on port 9: the token request fails, and nothing else is tried.
  process.env.MDT_CONTROL_PLANE_URL = "http://127.0.0.1:9";

  const result = await executeRun(assignment("run-84000000"), "runner-token");

  expect(result.status).toBe("failed");
  expect(result.blockedReason).toBe("installation_token_refused");
  expect(result.pullRequest).toBeUndefined();
  expect(result.workspacePath).not.toBeNull();
  expect(removed).toEqual([]);
});

it("keeps the worktree even when its keep file cannot be written", async () => {
  session.writes = true;
  session.keepFails = true;
  removed.length = 0;
  process.env.MDT_REPO_ROOT = await makeRepo();

  const result = await executeRun(assignment("run-85000000"), "runner-token");

  expect(result.status).toBe("failed");
  expect(result.workspacePath).not.toBeNull();
  // The intent to keep protects the work when the marker could not be written.
  expect(removed).toEqual([]);
  expect(existsSync(result.workspacePath ?? "")).toBe(true);
  const errors = result.events.filter((event) => event.eventType === "error");
  expect(errors.some((event) => (event.payload as { workspaceKept?: boolean }).workspaceKept)).toBe(
    true,
  );
  expect(
    errors.some((event) =>
      String((event.payload as { message?: string }).message ?? "").includes(
        "keep file could not be written",
      ),
    ),
  ).toBe(true);
});

it("fails the run with the reason on record, and keeps the work, when the session itself throws", async () => {
  session.writes = true;
  session.throws = true;
  removed.length = 0;
  process.env.MDT_REPO_ROOT = await makeRepo();

  const result = await executeRun(assignment("run-66666666"), "runner-token");

  expect(result.status).toBe("failed");
  expect(result.workspacePath).not.toBeNull();
  expect(existsSync(result.workspacePath as string)).toBe(true);
  expect(existsSync(join(dirname(result.workspacePath as string), "keep"))).toBe(true);
  expect(removed).toHaveLength(0);
  const errors = result.events.filter((event) => event.eventType === "error");
  expect(errors).toHaveLength(1);
  expect(errors[0].payload).toMatchObject({
    reason: "agent_session_error",
    workspaceKept: true,
  });
  expect(JSON.stringify(errors[0].payload)).toContain("command not found");
});
