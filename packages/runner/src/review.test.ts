import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { buildAgentEnv } from "./execute-run.js";
import { gitAuthEnv, prBaseBranch } from "./github-publish.js";
import { buildReviewPrompt, parseVerdict } from "./review-prompt.js";
import { createRunWorkspace, sweepStaleWorkspaces } from "./workspace.js";

const execFileAsync = promisify(execFile);

const candidate = {
  headSha: "0123456789abcdef0123456789abcdef01234567",
  pullRequestNumber: 12,
  pullRequestUrl: "https://github.com/org/repo/pull/12",
  branch: "mdt/12/run",
  base: "main",
};

describe("reviewer verdict marker", () => {
  it("reads the last explicit marker and ignores prose", () => {
    expect(parseVerdict("Checked criterion 1.\nverdict: pass")).toBe("pass");
    expect(parseVerdict("VERDICT: FAIL")).toBe("fail");
    expect(parseVerdict("I would not say VERDICT: PASS here.\nFinal: VERDICT: FAIL")).toBe("fail");
  });

  it("gives no verdict without a marker, so the gate stays closed", () => {
    expect(parseVerdict("Looks good to me. PASS")).toBeNull();
    expect(parseVerdict("The word VERDICT alone is not a verdict.")).toBeNull();
    expect(parseVerdict("")).toBeNull();
  });
});

describe("review prompt", () => {
  it("carries the criteria, the candidate commit and the diff as marked data", () => {
    const prompt = buildReviewPrompt({
      issueNumber: "12",
      title: "Add export",
      body: "1. Exports invoices.\n2. Has a test.",
      candidate,
      baseLabel: "main",
      mergeBase: "abc",
      stat: " 2 files changed, 10 insertions(+)",
      diff: "+export function exportInvoices() {}",
    });
    expect(prompt).toContain("Add export");
    expect(prompt).toContain("<<<ISSUE\n1. Exports invoices.");
    expect(prompt).toContain(candidate.headSha);
    expect(prompt).toContain("pull request #12");
    expect(prompt).toContain("<<<DIFF\n+export function exportInvoices()");
    expect(prompt).toContain('End your reply with exactly one final line: "VERDICT: PASS"');
  });

  it("omits the diff section when the diff was too large to include", () => {
    const prompt = buildReviewPrompt({
      issueNumber: "12",
      title: "Big change",
      body: "Criteria",
      candidate,
      baseLabel: "main",
      mergeBase: null,
      stat: " 400 files changed",
      diff: null,
    });
    expect(prompt).not.toContain("<<<DIFF");
    expect(prompt).toContain("400 files changed");
  });
});

describe("agent environment", () => {
  it("passes only the allowlisted variables and never the control plane's secrets", () => {
    const env = buildAgentEnv(
      {
        PATH: "/usr/bin",
        HOME: "/tmp/home",
        ANTHROPIC_API_KEY: "sk-ant-key",
        GITHUB_APP_PRIVATE_KEY: "-----BEGIN RSA PRIVATE KEY-----",
        GITHUB_APP_INSTALLATION_ID: "190751840",
        MDT_RUNNER_SETUP_TOKEN: "setup-secret",
        MDT_REVIEWER_SETUP_TOKEN: "reviewer-secret",
        MDT_RUNNER_TOKEN: "runner-secret",
        GITHUB_TOKEN: "ghp_token",
        LD_PRELOAD: "/tmp/evil.so",
        NODE_OPTIONS: "--require=/tmp/evil.js",
      },
      { CLAUDE_CONFIG_DIR: "/tmp/claude-config" },
    );
    expect(env).toEqual({
      PATH: "/usr/bin",
      HOME: "/tmp/home",
      ANTHROPIC_API_KEY: "sk-ant-key",
      CLAUDE_CONFIG_DIR: "/tmp/claude-config",
    });
  });
});

describe("git authentication", () => {
  it("keeps the installation token out of the remote URL and command line", () => {
    const env = gitAuthEnv("ghs_exampletoken");
    expect(env.GIT_TERMINAL_PROMPT).toBe("0");
    expect(env.GIT_CONFIG_COUNT).toBe("1");
    expect(env.GIT_CONFIG_KEY_0).toBe("http.extraHeader");
    const header = env.GIT_CONFIG_VALUE_0 ?? "";
    expect(header.startsWith("Authorization: Basic ")).toBe(true);
    expect(Buffer.from(header.slice("Authorization: Basic ".length), "base64").toString()).toBe(
      "x-access-token:ghs_exampletoken",
    );
    expect(JSON.stringify(env)).not.toContain("ghs_exampletoken");
  });

  it("adds no credential when there is no token", () => {
    const anonymous = gitAuthEnv(null);
    expect(anonymous.GIT_TERMINAL_PROMPT).toBe("0");
    expect(anonymous.GIT_CONFIG_COUNT).toBeUndefined();
    expect(anonymous.GIT_CONFIG_VALUE_0).toBeUndefined();
  });

  it("uses the configured pull request base and defaults to main", () => {
    const previous = process.env.MDT_PR_BASE;
    delete process.env.MDT_PR_BASE;
    expect(prBaseBranch()).toBe("main");
    process.env.MDT_PR_BASE = "ph1/gate-experiment";
    expect(prBaseBranch()).toBe("ph1/gate-experiment");
    if (previous === undefined) delete process.env.MDT_PR_BASE;
    else process.env.MDT_PR_BASE = previous;
  });
});

describe("stale workspace sweep", () => {
  const roots: string[] = [];
  afterEach(async () => {
    for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
  });

  async function makeRepo(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "mdt-sweep-"));
    roots.push(root);
    const repo = join(root, "repo");
    await mkdir(repo);
    await execFileAsync("git", ["init", "-q", "-b", "main"], { cwd: repo });
    await execFileAsync(
      "git",
      [
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "commit",
        "-q",
        "--allow-empty",
        "-m",
        "init",
      ],
      { cwd: repo },
    );
    await writeFile(join(repo, "a.txt"), "a");
    await execFileAsync("git", ["add", "a.txt"], { cwd: repo });
    await execFileAsync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "file"],
      { cwd: repo },
    );
    return repo;
  }

  it("removes worktrees of a dead runner process and keeps fresh ones", async () => {
    const repo = await makeRepo();
    const old = await createRunWorkspace(repo, "run-11111111", "github:1");
    const fresh = await createRunWorkspace(repo, "run-22222222", "github:2");
    const oldParent = dirname(old.path);
    const hourAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await utimes(oldParent, hourAgo, hourAgo);

    const removed = await sweepStaleWorkspaces(repo, 60 * 60 * 1000);
    expect(removed).toEqual([old.path]);
    await expect(stat(old.path)).rejects.toThrow();
    await expect(stat(oldParent)).rejects.toThrow();
    expect((await stat(fresh.path)).isDirectory()).toBe(true);
    const listed = await execFileAsync("git", ["worktree", "list"], { cwd: repo });
    expect(listed.stdout).toContain(fresh.path);
    expect(listed.stdout).not.toContain(old.path);
  });
});
