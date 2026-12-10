import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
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
  hidesEdit: false,
  branchBeyond: false,
  detachesAndCommits: false,
  stagesDraft: null as Buffer | null,
  stagesDraftAndRenames: false,
  embedsRepo: false,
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
      const git = promisify(execFile);
      const agent = ["-c", "user.name=agent", "-c", "user.email=agent@example.com"];
      if (session.commitsOverlay) {
        await writeFile(join(options.cwd, ".claude", "settings.json"), "{}");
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
      if (session.hidesEdit) {
        // A tracked file edited behind git's back: `git status` stays clean.
        await appendFile(join(options.cwd, "a.txt"), "a draft nobody sees\n");
        await git("git", ["update-index", "--assume-unchanged", "a.txt"], { cwd: options.cwd });
      }
      if (session.branchBeyond) {
        // The candidate, then one more commit on the assigned branch; the checkout is
        // left at the candidate. The publisher pushes the checkout; the branch holds more.
        await writeFile(join(options.cwd, "answer.ts"), "export const answer = 42;\n");
        await git("git", [...agent, "add", "answer.ts"], { cwd: options.cwd });
        await git("git", [...agent, "commit", "-q", "-m", "candidate"], { cwd: options.cwd });
        await writeFile(join(options.cwd, "more.ts"), "export const more = 1;\n");
        await git("git", [...agent, "add", "more.ts"], { cwd: options.cwd });
        await git("git", [...agent, "commit", "-q", "-m", "more"], { cwd: options.cwd });
        await git("git", ["checkout", "-q", "--detach", "HEAD~1"], { cwd: options.cwd });
      }
      if (session.detachesAndCommits) {
        // A commit on a detached checkout, then back to the assigned branch: the
        // commit is on no branch, remembered by the worktree's history alone.
        const { stdout: branch } = await git("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
          cwd: options.cwd,
        });
        await git("git", ["checkout", "-q", "--detach"], { cwd: options.cwd });
        await writeFile(join(options.cwd, "loose.ts"), "export const loose = true;\n");
        await git("git", [...agent, "add", "loose.ts"], { cwd: options.cwd });
        await git("git", [...agent, "commit", "-q", "-m", "loose"], { cwd: options.cwd });
        await git("git", ["checkout", "-q", branch.trim()], { cwd: options.cwd });
      }
      if (session.stagesDraft) {
        // A draft staged, then the file on disk restored to the committed text: the
        // staged version is the only named copy of the draft. The name is given as
        // bytes: it may hold a non-ASCII letter, a tab, a colon, a byte that is not
        // UTF-8. Staging goes the way an agent does it, `git add -u`: no name is handed
        // to git as a pathspec.
        const file = session.stagesDraft;
        // The path as bytes too: a string would carry the name re-encoded.
        const path = Buffer.concat([Buffer.from(`${options.cwd}/`), file]);
        let committed: Buffer;
        if (existsSync(path)) {
          committed = await readFile(path);
        } else {
          committed = Buffer.from("the committed text\n");
          await writeFile(path, committed);
          await git(
            "git",
            [...agent, "add", "-A", "--", ".", ":(exclude).claude", ":(exclude).mcp.json"],
            { cwd: options.cwd },
          );
          await git("git", [...agent, "commit", "-q", "-m", "add a file"], {
            cwd: options.cwd,
          });
        }
        const draft = Buffer.concat([Buffer.from("a draft, staged in "), file, Buffer.from("\n")]);
        await writeFile(path, draft);
        await git("git", ["add", "-u", "--", "."], { cwd: options.cwd });
        await writeFile(path, committed);
        await writeFile(join(options.cwd, "answer.ts"), "export const answer = 42;\n");
      }
      if (session.stagesDraftAndRenames) {
        // A draft staged under one name, then renamed on disk and edited again before
        // the runner commits: git calls the staged file a rename (one path in the index,
        // another one on disk). Restaging everything would overwrite the staged draft.
        await writeFile(join(options.cwd, "a.txt"), "a draft, staged\n");
        await git("git", ["add", "a.txt"], { cwd: options.cwd });
        await rename(join(options.cwd, "a.txt"), join(options.cwd, "revised.md"));
        await appendFile(join(options.cwd, "revised.md"), "and renamed, then edited\n");
        await git("git", ["add", "-N", "revised.md"], { cwd: options.cwd });
        await writeFile(join(options.cwd, "answer.ts"), "export const answer = 42;\n");
      }
      if (session.embedsRepo) {
        // The agent started a project of its own inside the worktree: its commits
        // live in its object store, not in the outer repository's.
        const inner = join(options.cwd, "example-project");
        await mkdir(inner);
        await git("git", ["init", "-q", "-b", "main"], { cwd: inner });
        await writeFile(join(inner, "design.md"), "the design\n");
        await git("git", ["add", "design.md"], { cwd: inner });
        await git("git", [...agent, "commit", "-q", "-m", "design"], { cwd: inner });
        await writeFile(join(options.cwd, "answer.ts"), "export const answer = 42;\n");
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
  session.hidesEdit = false;
  session.branchBeyond = false;
  session.detachesAndCommits = false;
  session.stagesDraft = null;
  session.stagesDraftAndRenames = false;
  session.embedsRepo = false;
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

async function controlPlaneWithToken(): Promise<{ port: number; close: () => void }> {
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
  return { port, close: () => controlPlane.close() };
}

const draftNames = [
  { title: "an ASCII name", name: Buffer.from("a.txt") },
  { title: "a non-ASCII name", name: Buffer.from("résumé.md") },
  { title: "a name with a tab", name: Buffer.from("notes\twith-tabs.md") },
  { title: "a name starting with a colon", name: Buffer.from(":notes.md") },
  {
    title: "a name with a byte that is not UTF-8",
    name: Buffer.concat([Buffer.from("notes-"), Buffer.from([0xff]), Buffer.from(".md")]),
  },
];

it.each(draftNames)(
  "keeps a staged draft under $title that restaging would have overwritten, under a ref",
  async ({ name }) => {
    const file = name.toString("utf8");
    session.stagesDraft = name;
    removed.length = 0;
    const repo = await makeRepo();
    process.env.MDT_REPO_ROOT = repo;
    process.env.GITHUB_OWNER = "org";
    process.env.GITHUB_REPO = "repo";
    const controlPlane = await controlPlaneWithToken();
    process.env.MDT_CONTROL_PLANE_URL = `http://127.0.0.1:${controlPlane.port}`;
    try {
      const result = await executeRun(assignment("run-87000000"), "runner-token");

      expect(result.status).toBe("succeeded");
      expect(published).toHaveLength(1);
      const refs = result.events.filter((event) => event.eventType === "recovery.refs");
      expect(refs).toHaveLength(1);
      expect((refs[0]?.payload as { refs: string[] } | undefined)?.refs).toEqual([
        "refs/mdt-recovery/run-87000000/index",
      ]);
      // The staged draft is in the repository, under its name, after the worktree is gone
      // (the tree is read NUL-delimited: the name is compared as bytes).
      const { stdout: tree } = await execFileAsync(
        "git",
        ["ls-tree", "-r", "-z", "refs/mdt-recovery/run-87000000/index"],
        { cwd: repo, encoding: "buffer" },
      );
      const entries = tree.toString("utf8").split("\0").filter(Boolean);
      const entry = entries.find((record) => record.endsWith(`\t${file}`));
      expect(entry).toBeDefined();
      const blob = entry?.slice(0, entry.indexOf("\t")).split(" ")[2];
      const { stdout } = await execFileAsync("git", ["cat-file", "blob", blob ?? ""], {
        cwd: repo,
        encoding: "buffer",
      });
      expect(
        Buffer.compare(
          stdout,
          Buffer.concat([Buffer.from("a draft, staged in "), name, Buffer.from("\n")]),
        ),
      ).toBe(0);
    } finally {
      controlPlane.close();
    }
  },
);

it("keeps a staged draft that was renamed and edited before the commit, under a ref", async () => {
  session.stagesDraftAndRenames = true;
  removed.length = 0;
  const repo = await makeRepo();
  process.env.MDT_REPO_ROOT = repo;
  process.env.GITHUB_OWNER = "org";
  process.env.GITHUB_REPO = "repo";
  const controlPlane = await controlPlaneWithToken();
  process.env.MDT_CONTROL_PLANE_URL = `http://127.0.0.1:${controlPlane.port}`;
  try {
    const result = await executeRun(assignment("run-89000000"), "runner-token");

    // The published candidate holds the final text; the staged draft is kept under the
    // run's index ref, whatever git called the change afterwards.
    expect(result.status).toBe("succeeded");
    expect(published).toHaveLength(1);
    const { stdout: revised } = await execFileAsync(
      "git",
      ["show", `${published[0]?.headSha ?? ""}:revised.md`],
      { cwd: repo },
    );
    expect(revised).toContain("and renamed, then edited");
    const { stdout: draft } = await execFileAsync(
      "git",
      ["show", "refs/mdt-recovery/run-89000000/index:a.txt"],
      { cwd: repo },
    );
    expect(draft).toBe("a draft, staged\n");
    const refs = result.events.find((event) => event.eventType === "recovery.refs");
    expect((refs?.payload as { refs: string[] } | undefined)?.refs).toEqual([
      "refs/mdt-recovery/run-89000000/index",
    ]);
  } finally {
    controlPlane.close();
  }
});
it("keeps the worktree, after publishing, while it holds a repository of its own", async () => {
  session.embedsRepo = true;
  removed.length = 0;
  const repo = await makeRepo();
  process.env.MDT_REPO_ROOT = repo;
  process.env.GITHUB_OWNER = "org";
  process.env.GITHUB_REPO = "repo";
  const controlPlane = await controlPlaneWithToken();
  process.env.MDT_CONTROL_PLANE_URL = `http://127.0.0.1:${controlPlane.port}`;
  try {
    const result = await executeRun(assignment("run-88000000"), "runner-token");

    expect(result.status).toBe("succeeded");
    expect(published).toHaveLength(1);
    expect(result.workspacePath).not.toBeNull();
    expect(existsSync(join(result.workspacePath ?? "", "example-project", "design.md"))).toBe(true);
    expect(removed).toEqual([]);
    const left = result.events.find((event) => event.eventType === "candidate.files_left");
    expect((left?.payload as { message: string } | undefined)?.message).toContain(
      "1 embedded repository",
    );
  } finally {
    controlPlane.close();
  }
});

it("keeps a tracked file the agent edited behind git's back, after publishing", async () => {
  // The candidate is published; the edit was never shown by git, so it is in no
  // commit: the worktree that holds it stays.
  session.writes = true;
  session.hidesEdit = true;
  removed.length = 0;
  const repo = await makeRepo();
  process.env.MDT_REPO_ROOT = repo;
  process.env.GITHUB_OWNER = "org";
  process.env.GITHUB_REPO = "repo";
  const controlPlane = await controlPlaneWithToken();
  process.env.MDT_CONTROL_PLANE_URL = `http://127.0.0.1:${controlPlane.port}`;
  try {
    const result = await executeRun(assignment("run-86000000"), "runner-token");

    expect(published).toHaveLength(1);
    expect(result.status).toBe("succeeded");
    expect(result.workspacePath).not.toBeNull();
    expect(await readFile(join(result.workspacePath ?? "", "a.txt"), "utf8")).toContain(
      "a draft nobody sees",
    );
    expect(existsSync(join(dirname(result.workspacePath ?? ""), "keep"))).toBe(true);
    expect(removed).toEqual([]);
    const left = result.events.find((event) => event.eventType === "candidate.files_left");
    expect((left?.payload as { message?: string } | undefined)?.message).toContain(
      "git was told not to look at",
    );
  } finally {
    controlPlane.close();
  }
});

it("keeps the worktree when the assigned branch holds a commit beyond the published candidate", async () => {
  session.branchBeyond = true;
  removed.length = 0;
  const repo = await makeRepo();
  process.env.MDT_REPO_ROOT = repo;
  process.env.GITHUB_OWNER = "org";
  process.env.GITHUB_REPO = "repo";
  const controlPlane = await controlPlaneWithToken();
  process.env.MDT_CONTROL_PLANE_URL = `http://127.0.0.1:${controlPlane.port}`;
  try {
    const result = await executeRun(assignment("run-87000000"), "runner-token");

    expect(published).toHaveLength(1);
    expect(result.status).toBe("succeeded");
    expect(result.workspacePath).not.toBeNull();
    // The commit is in the branch the worktree still carries.
    await execFileAsync("git", ["cat-file", "-e", `refs/heads/${result.branch}:more.ts`], {
      cwd: repo,
    });
    expect(existsSync(join(dirname(result.workspacePath ?? ""), "keep"))).toBe(true);
    expect(removed).toEqual([]);
    const left = result.events.find((event) => event.eventType === "candidate.files_left");
    expect((left?.payload as { message?: string } | undefined)?.message).toContain(
      "1 commit(s) on the assigned branch beyond it",
    );
    // The branch still holds the commit.
    const { stdout } = await execFileAsync(
      "git",
      ["rev-list", "--count", `${published[0]?.headSha}..refs/heads/${result.branch}`],
      {
        cwd: repo,
      },
    );
    expect(stdout.trim()).toBe("1");
  } finally {
    controlPlane.close();
  }
});

it("gives a commit the worktree alone remembered a recovery ref, then removes the worktree", async () => {
  session.detachesAndCommits = true;
  session.throws = true;
  removed.length = 0;
  const repo = await makeRepo();
  process.env.MDT_REPO_ROOT = repo;

  const result = await executeRun(assignment("run-88000000"), "runner-token");

  expect(result.status).toBe("failed");
  expect(result.events.find((event) => event.eventType === "error")?.payload).toMatchObject({
    reason: "agent_session_error",
  });
  // Nothing in the tree or on the branch: the commit lives in the history only.
  expect(result.workspacePath).toBeNull();
  expect(removed).toHaveLength(1);
  const refs = (
    result.events.find((event) => event.eventType === "recovery.refs")?.payload as
      | { refs?: string[] }
      | undefined
  )?.refs as string[];
  expect(refs).toHaveLength(1);
  expect(refs?.[0]).toMatch(/^refs\/mdt-recovery\/run-88000000\/1$/);
  const { stdout } = await execFileAsync("git", ["rev-parse", refs?.[0] ?? ""], { cwd: repo });
  const { stdout: subject } = await execFileAsync(
    "git",
    ["log", "--format=%s", "-1", stdout.trim()],
    { cwd: repo },
  );
  expect(subject.trim()).toBe("loose");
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
