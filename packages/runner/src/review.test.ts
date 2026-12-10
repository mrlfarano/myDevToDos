import { execFile, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import {
  appendFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, delimiter, dirname, join, sep } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import {
  commitAgentChanges,
  commitsOutsideTheTree,
  embeddedRepositories,
  filesOutsideTheTree,
  hasUnpublishedChanges,
  leftovers,
  overlayFilesInDiff,
  preserveHistory,
  RECOVERY_REF_PREFIX,
  unpublishedReason,
} from "./agent-commit.js";
import { buildAgentEnv } from "./execute-run.js";
import {
  anonymousGitEnv,
  assertPullRequestHead,
  gitAuthEnv,
  prBaseBranch,
  pushBranchAndOpenDraftPr,
} from "./github-publish.js";
import { prepareCandidate } from "./review-candidate.js";
import { buildReviewPrompt, parseVerdict } from "./review-prompt.js";
import {
  createRunWorkspace,
  keepWorkspace,
  removeDetachedWorktree,
  removeWorkspace,
  sweepStaleWorkspaces,
} from "./workspace.js";

const execFileAsync = promisify(execFile);

const candidate = {
  headSha: "0123456789abcdef0123456789abcdef01234567",
  pullRequestNumber: 12,
  pullRequestUrl: "https://github.com/org/repo/pull/12",
  branch: "mdt/12/run",
  base: "main",
};

describe("reviewer verdict marker", () => {
  it("reads a single marker line that ends the reply", () => {
    expect(parseVerdict("Checked criterion 1.\nVERDICT: PASS")).toBe("pass");
    expect(parseVerdict("Checked criterion 1.\nverdict: pass")).toBe("pass");
    expect(parseVerdict("VERDICT: FAIL")).toBe("fail");
    expect(parseVerdict("Criterion 2 is not met.\nVERDICT: FAIL \n")).toBe("fail");
  });

  it("gives no verdict without a marker, so the gate stays closed", () => {
    expect(parseVerdict("Looks good to me. PASS")).toBeNull();
    expect(parseVerdict("The word VERDICT alone is not a verdict.")).toBeNull();
    expect(parseVerdict("")).toBeNull();
  });

  it("does not read a quoted, repeated or unfinished line as a verdict", () => {
    expect(parseVerdict('The template says "VERDICT: PASS" at the end.')).toBeNull();
    expect(parseVerdict("VERDICT: PASS\nOn second thought, criterion 3 fails.")).toBeNull();
    expect(parseVerdict("VERDICT: PASS\nVERDICT: FAIL")).toBeNull();
    expect(parseVerdict("VERDICT: PASS, with one remark")).toBeNull();
    expect(parseVerdict("I would not say VERDICT: PASS here.\nFinal: VERDICT: FAIL")).toBeNull();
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
        // Neither a Git credential helper nor an SSH agent reaches the agent.
        SSH_AUTH_SOCK: "/tmp/agent.sock",
        GIT_CONFIG_COUNT: "2",
        GIT_ASKPASS: "/tmp/ask-pass",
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
    // Whatever git configuration the test process inherited (a sandbox may inject
    // GIT_CONFIG_*), the function adds none of its own without a token.
    const inherited = Object.entries(process.env).filter(([key]) => key.startsWith("GIT_CONFIG_"));
    for (const [key] of inherited) delete process.env[key];
    try {
      const anonymous = gitAuthEnv(null);
      expect(anonymous.GIT_TERMINAL_PROMPT).toBe("0");
      expect(anonymous.GIT_CONFIG_COUNT).toBeUndefined();
      expect(anonymous.GIT_CONFIG_VALUE_0).toBeUndefined();
    } finally {
      for (const [key, value] of inherited) process.env[key] = value;
    }
  });

  it("carries no Git or SSH configuration of the runner's user, token or not", () => {
    const names = [
      "GIT_CONFIG_COUNT",
      "GIT_CONFIG_KEY_0",
      "GIT_CONFIG_VALUE_0",
      "GIT_ASKPASS",
      "SSH_AUTH_SOCK",
    ];
    const saved = names.map((name) => [name, process.env[name]] as const);
    Object.assign(process.env, {
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "credential.helper",
      GIT_CONFIG_VALUE_0: "store",
      GIT_ASKPASS: "/bin/true",
      SSH_AUTH_SOCK: "/run/user/1000/keyring/ssh",
    });
    try {
      const anonymous = gitAuthEnv(null);
      for (const name of names) expect(anonymous[name], name).toBeUndefined();
      // With a token exactly one Git variable travels: the one that carries it, never
      // the credential helper the runner inherited.
      const withToken = gitAuthEnv("ghs_exampletoken");
      expect(withToken.GIT_CONFIG_COUNT).toBe("1");
      expect(withToken.GIT_CONFIG_KEY_0).toBe("http.extraHeader");
      expect(withToken.GIT_ASKPASS).toBeUndefined();
      expect(withToken.SSH_AUTH_SOCK).toBeUndefined();
    } finally {
      for (const [name, value] of saved) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  it("fetches the configured address as configured with a token too, whatever the user's git says", () => {
    // A rewrite rule in the user's global configuration would send the fetch elsewhere.
    const home = mkdtempSync(join(tmpdir(), "mdt-user-home-"));
    try {
      writeFileSync(
        join(home, ".gitconfig"),
        '[url "/elsewhere/"]\n\tinsteadOf = "/configured/"\n',
      );
      const tokenEnv = { ...gitAuthEnv("token-123"), HOME: home };
      const shown = spawnSync("git", ["ls-remote", "--get-url", "/configured/origin"], {
        env: tokenEnv,
        encoding: "utf8",
      });
      expect(shown.stdout.trim()).toBe("/configured/origin");
      // The user's git reads that file as its global configuration.
      const userGit = spawnSync("git", ["ls-remote", "--get-url", "/configured/origin"], {
        env: { ...process.env, HOME: home, GIT_CONFIG_GLOBAL: join(home, ".gitconfig") },
        encoding: "utf8",
      });
      expect(userGit.stdout.trim()).toBe("/elsewhere/origin");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("reads without any credential of the user when there is no token", () => {
    const env = anonymousGitEnv();
    expect(env.GIT_TERMINAL_PROMPT).toBe("0");
    expect(env.GIT_CONFIG_NOSYSTEM).toBe("1");
    expect(env.GIT_CONFIG_GLOBAL).toBe("/dev/null");
    expect(env.GIT_SSH_COMMAND).toBe("false");
    expect(env.SSH_AUTH_SOCK).toBeUndefined();
    expect(env.GIT_CONFIG_COUNT).toBeUndefined();
    // No home directory of the user: no ~/.gitconfig, no ~/.git-credentials, no keys.
    expect(env.HOME).not.toBe(process.env.HOME);
    expect(env.HOME).toBeTruthy();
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

const roots: string[] = [];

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

describe("publication", () => {
  afterEach(async () => {
    for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
    delete process.env.MDT_PUBLISH_MODE;
  });

  it("pushes the commit it reports, in gh mode too, when the checkout sits elsewhere", async () => {
    // base -> A -> B on the branch, the checkout detached at A: the run reports A,
    // so the remote branch must hold A, whatever the local branch points at.
    const root = await mkdtemp(join(tmpdir(), "mdt-publish-"));
    roots.push(root);
    const repo = join(root, "repo");
    const remote = join(root, "remote.git");
    await mkdir(repo);
    await execFileAsync("git", ["init", "-q", "-b", "main"], { cwd: repo });
    await execFileAsync("git", ["init", "-q", "--bare", "-b", "main", remote]);
    await writeFile(join(repo, "a.txt"), "a");
    await execFileAsync("git", ["add", "a.txt"], { cwd: repo });
    const who = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
    await execFileAsync("git", [...who, "commit", "-q", "-m", "base"], { cwd: repo });
    await writeFile(join(repo, "a.txt"), "A");
    await execFileAsync("git", [...who, "commit", "-q", "-am", "A"], { cwd: repo });
    const { stdout: a } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: repo });
    await writeFile(join(repo, "a.txt"), "B");
    await execFileAsync("git", [...who, "commit", "-q", "-am", "B"], { cwd: repo });
    await execFileAsync("git", ["remote", "add", "origin", remote], { cwd: repo });
    await execFileAsync("git", ["checkout", "-q", "--detach", "HEAD~1"], { cwd: repo });
    // A stand-in for the two `gh` calls.
    const bin = join(root, "bin");
    await mkdir(bin);
    await writeFile(
      join(bin, "gh"),
      [
        "#!/bin/sh",
        'case "$1 $2" in',
        '  "pr create") echo "https://github.com/org/repo/pull/7";;',
        '  "pr view") printf \'{"number":7,"headRefOid":"%s","headRefName":"mdt/github-12/run-12345678","headRepository":{"name":"repo"},"headRepositoryOwner":{"login":"org"}}\' "$GH_PR_HEAD";;',
        "esac",
        "",
      ].join("\n"),
    );
    await chmodSync(join(bin, "gh"), 0o755);
    process.env.MDT_PUBLISH_MODE = "gh";
    const savedPath = process.env.PATH;
    process.env.PATH = `${bin}${delimiter}${savedPath}`;
    // The pull request the stand-in reports sits on the candidate, as the push left it.
    process.env.GH_PR_HEAD = a.trim();
    try {
      const pr = await pushBranchAndOpenDraftPr({
        repoRoot: repo,
        branch: "mdt/github-12/run-12345678",
        owner: "org",
        repo: "repo",
        issueNumber: "12",
        title: "Add the answer",
        body: "Criteria",
      });
      expect(pr.headSha).toBe(a.trim());
      const { stdout } = await execFileAsync(
        "git",
        ["ls-remote", remote, "refs/heads/mdt/github-12/run-12345678"],
        { cwd: repo },
      );
      expect(stdout.split("\t")[0]).toBe(a.trim());
    } finally {
      process.env.PATH = savedPath;
      delete process.env.GH_PR_HEAD;
    }
  });

  it("refuses a pull request answer that names no branch or no repository", () => {
    // What the GitHub App answers is checked as strictly as what gh answers: the head
    // commit alone says nothing about the branch or the repository the PR sits on.
    const sha = "a".repeat(40);
    const branch = "mdt/github-12/run-12345678";
    expect(() =>
      assertPullRequestHead({
        reported: sha,
        branch: "",
        sha,
        expectedBranch: branch,
        repository: "org/repo",
        expectedRepository: "org/repo",
      }),
    ).toThrow(`on branch no branch named, not on ${branch}`);
    expect(() =>
      assertPullRequestHead({
        reported: sha,
        branch,
        sha,
        expectedBranch: branch,
        repository: null,
        expectedRepository: "org/repo",
      }),
    ).toThrow("on repository no repository named, not on org/repo");
    expect(() =>
      assertPullRequestHead({
        reported: sha,
        branch,
        sha,
        expectedBranch: branch,
        repository: "other/repo",
        expectedRepository: "org/repo",
      }),
    ).toThrow("on repository other/repo, not on org/repo");
    expect(() =>
      assertPullRequestHead({
        reported: sha,
        branch,
        sha,
        expectedBranch: branch,
        repository: "org/repo",
        expectedRepository: "org/repo",
      }),
    ).not.toThrow();
  });

  it("refuses to report a candidate the pull request is not on", async () => {
    // The branch moved between the push and the pull request's answer: the run must
    // not report success for a candidate the pull request does not hold.
    const root = await mkdtemp(join(tmpdir(), "mdt-publish-"));
    roots.push(root);
    const repo = join(root, "repo");
    const remote = join(root, "remote.git");
    await mkdir(repo);
    await execFileAsync("git", ["init", "-q", "-b", "main"], { cwd: repo });
    await execFileAsync("git", ["init", "-q", "--bare", "-b", "main", remote]);
    await writeFile(join(repo, "a.txt"), "a");
    await execFileAsync("git", ["add", "a.txt"], { cwd: repo });
    const who = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
    await execFileAsync("git", [...who, "commit", "-q", "-m", "base"], { cwd: repo });
    await execFileAsync("git", ["remote", "add", "origin", remote], { cwd: repo });
    const { stdout: sha } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: repo });
    const bin = join(root, "bin");
    await mkdir(bin);
    await writeFile(
      join(bin, "gh"),
      [
        "#!/bin/sh",
        'case "$1 $2" in',
        '  "pr create") echo "https://github.com/org/repo/pull/7";;',
        '  "pr view") echo \'{"number":7,"headRefOid":"0000000000000000000000000000000000000000"}\';;',
        "esac",
        "",
      ].join("\n"),
    );
    await chmodSync(join(bin, "gh"), 0o755);
    process.env.MDT_PUBLISH_MODE = "gh";
    const savedPath = process.env.PATH;
    process.env.PATH = `${bin}${delimiter}${savedPath}`;
    try {
      await expect(
        pushBranchAndOpenDraftPr({
          repoRoot: repo,
          branch: "mdt/github-12/run-12345678",
          owner: "org",
          repo: "repo",
          issueNumber: "12",
          title: "Add the answer",
          body: "Criteria",
        }),
      ).rejects.toThrow(
        `the pull request is on 0000000000000000000000000000000000000000, not on the candidate ${sha.trim()}`,
      );
    } finally {
      process.env.PATH = savedPath;
    }
  });
});

describe("stale workspace sweep", () => {
  afterEach(async () => {
    for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
  });

  it("removes only worktrees of a dead owner and keeps the rest", async () => {
    const repo = await makeRepo();
    const old = await createRunWorkspace(repo, "run-11111111", "github:1");
    const fresh = await createRunWorkspace(repo, "run-22222222", "github:2");
    const kept = await createRunWorkspace(repo, "run-33333333", "github:3");
    const oldParent = dirname(old.path);
    const keptParent = dirname(kept.path);
    const dead = spawnSync(process.execPath, ["-e", ""]).pid as number;
    const hourAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    // The owner died some time ago; the files keep every other field the runner wrote.
    const die = async (parent: string) => {
      const owner = JSON.parse(await readFile(join(parent, "owner.json"), "utf8")) as Record<
        string,
        unknown
      >;
      await writeFile(join(parent, "owner.json"), JSON.stringify({ ...owner, pid: dead }));
      await utimes(parent, hourAgo, hourAgo);
      return owner;
    };
    await die(oldParent);
    const owner = await die(keptParent);
    expect(owner.repoRoot).toBe(repo);
    await writeFile(join(keptParent, "keep"), "publish_failed\n");
    // A directory with the runner's prefix but no owner file is not ours to delete.
    const foreign = await mkdtemp(join(tmpdir(), "mdt-worktree-"));
    await utimes(foreign, hourAgo, hourAgo);
    // A stale workspace of another repository shares the temporary directory: the sweep
    // of this repository leaves it to that repository's runner, and git here refuses it.
    const otherRepo = await makeRepo();
    roots.push(otherRepo);
    const other = await createRunWorkspace(otherRepo, "run-44444444", "github:4");
    await die(dirname(other.path));
    // A workspace whose owner file predates the repository field is left alone too.
    const unattributed = await createRunWorkspace(repo, "run-55555555", "github:5");
    await writeFile(
      join(dirname(unattributed.path), "owner.json"),
      JSON.stringify({ pid: dead, runId: "run-55555555", startedAt: "" }),
    );
    await utimes(dirname(unattributed.path), hourAgo, hourAgo);

    const removed = await sweepStaleWorkspaces(repo, 60 * 60 * 1000);
    expect(removed).toEqual([old.path]);
    for (const path of [fresh.path, kept.path, foreign, other.path, unattributed.path]) {
      expect(removed).not.toContain(path);
    }
    await expect(stat(old.path)).rejects.toThrow();
    await expect(stat(oldParent)).rejects.toThrow();
    for (const path of [fresh.path, kept.path, foreign, other.path, unattributed.path]) {
      expect((await stat(path)).isDirectory()).toBe(true);
    }
    const listed = await execFileAsync("git", ["worktree", "list"], { cwd: repo });
    expect(listed.stdout).toContain(fresh.path);
    expect(listed.stdout).toContain(kept.path);
    expect(listed.stdout).toContain(unattributed.path);
    expect(listed.stdout).not.toContain(old.path);
    await rm(foreign, { recursive: true, force: true });
  });

  it("keeps the worktree of a dead runner while it holds unpublished work", async () => {
    const repo = await makeRepo();
    const dirty = await createRunWorkspace(repo, "run-66666666", "github:6");
    const committed = await createRunWorkspace(repo, "run-77777777", "github:7");
    const reverted = await createRunWorkspace(repo, "run-88888888", "github:8");
    const notes = await createRunWorkspace(repo, "run-99999999", "github:9");
    const configured = await createRunWorkspace(repo, "run-55555555", "github:5");
    const elsewhere = await createRunWorkspace(repo, "run-52525252", "github:52");
    const dead = spawnSync(process.execPath, ["-e", ""]).pid as number;
    const hourAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const die = async (parent: string) => {
      const file = join(parent, "owner.json");
      const owner = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
      await writeFile(file, JSON.stringify({ ...owner, pid: dead }));
      await utimes(parent, hourAgo, hourAgo);
    };
    // The agent left an uncommitted edit in one worktree, a commit in the other.
    await writeFile(join(dirty.path, "wip.ts"), "export const wip = true;\n");
    await writeFile(join(committed.path, "feature.ts"), "export const answer = 42;\n");
    await execFileAsync("git", ["add", "feature.ts"], { cwd: committed.path });
    await execFileAsync(
      "git",
      ["-c", "user.name=agent", "-c", "user.email=agent@example.com", "commit", "-q", "-m", "wip"],
      { cwd: committed.path },
    );
    // A change and its revert are two commits; a file the runner did not install is
    // work wherever it lies. What the runner installs itself is not.
    const commit = (path: string, message: string) =>
      execFileAsync(
        "git",
        [
          "-c",
          "user.name=agent",
          "-c",
          "user.email=agent@example.com",
          "commit",
          "-q",
          "-m",
          message,
        ],
        { cwd: path },
      );
    await writeFile(join(reverted.path, "draft.ts"), "export const draft = true;\n");
    await execFileAsync("git", ["add", "draft.ts"], { cwd: reverted.path });
    await commit(reverted.path, "draft");
    await rm(join(reverted.path, "draft.ts"));
    await execFileAsync("git", ["add", "-A"], { cwd: reverted.path });
    await commit(reverted.path, "revert");
    await mkdir(join(notes.path, ".agents"), { recursive: true });
    await writeFile(join(notes.path, ".agents", "notes.md"), "what I found\n");
    await mkdir(join(configured.path, ".claude"), { recursive: true });
    await writeFile(join(configured.path, ".claude", "settings.json"), "{}");
    await writeFile(join(configured.path, ".mcp.json"), "{}");
    // The agent committed on its branch, then moved the checkout back to the base:
    // HEAD holds nothing new, the branch holds the work.
    await writeFile(join(elsewhere.path, "moved.ts"), "export const moved = true;\n");
    await execFileAsync("git", ["add", "moved.ts"], { cwd: elsewhere.path });
    await commit(elsewhere.path, "moved");
    await execFileAsync("git", ["checkout", "-q", "--detach", elsewhere.baseSha], {
      cwd: elsewhere.path,
    });
    for (const workspace of [dirty, committed, reverted, notes, configured, elsewhere]) {
      await die(dirname(workspace.path));
    }

    const held: string[] = [];
    const first = await sweepStaleWorkspaces(repo, 60 * 60 * 1000, Date.now(), (path, reason) =>
      held.push(`${path}: ${reason}`),
    );
    expect(first).toEqual([configured.path]);
    expect(held).toHaveLength(5);
    expect(held.join("\n")).toContain("it has 1 file(s)");
    expect(held.join("\n")).toContain("it has commits beyond its starting point");
    for (const path of [dirty.path, committed.path, reverted.path, notes.path, elsewhere.path]) {
      expect((await stat(path)).isDirectory()).toBe(true);
    }

    // Once the work is gone, the worktree is what the sweep takes.
    await rm(join(dirty.path, "wip.ts"));
    await execFileAsync("git", ["reset", "-q", "--hard", "HEAD~1"], { cwd: committed.path });
    await execFileAsync("git", ["reset", "-q", "--hard", "HEAD~2"], { cwd: reverted.path });
    await rm(join(notes.path, ".agents"), { recursive: true });
    await execFileAsync("git", ["branch", "-D", elsewhere.branch], { cwd: repo });
    held.length = 0;
    expect(
      await sweepStaleWorkspaces(repo, 60 * 60 * 1000, Date.now(), (path) => held.push(path)),
    ).toEqual([dirty.path, committed.path, reverted.path, notes.path, elsewhere.path].sort());
    expect(held).toEqual([]);
  });
});

/** The message of a refused candidate preparation. */
async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected the candidate preparation to be refused");
}

describe("candidate origin", () => {
  afterEach(async () => {
    for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
    for (const name of ["GITHUB_OWNER", "GITHUB_REPO"]) delete process.env[name];
  });

  it("refuses a remote that answers to the runner user's own credentials", async () => {
    const repo = await makeRepo();
    await execFileAsync("git", ["remote", "add", "origin", "git@github.com:org/repo.git"], {
      cwd: repo,
    });
    process.env.GITHUB_OWNER = "org";
    process.env.GITHUB_REPO = "repo";
    await expect(prepareCandidate(repo, candidate, null)).rejects.toThrow(
      "never a remote that answers to this user's own credentials",
    );
    // Another host over HTTPS is not the served repository either.
    await execFileAsync(
      "git",
      ["remote", "set-url", "origin", "https://example.com/org/repo.git"],
      {
        cwd: repo,
      },
    );
    await expect(prepareCandidate(repo, candidate, null)).rejects.toThrow(
      "never a remote that answers to this user's own credentials",
    );
  });

  it("reads through a repository of its own, whatever the checkout's git configuration says", async () => {
    // A base commit on main and the candidate on a branch, in a repository on this
    // machine.
    const upstream = await makeRepo();
    const git = (cwd: string, args: string[]) =>
      execFileAsync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
        cwd,
      });
    await git(upstream, ["commit", "-q", "--allow-empty", "-m", "base"]);
    const { stdout: baseOut } = await execFileAsync("git", ["rev-parse", "HEAD"], {
      cwd: upstream,
    });
    const base = baseOut.trim();
    await git(upstream, ["checkout", "-q", "-b", "feature"]);
    await writeFile(join(upstream, "feature.ts"), "export const answer = 42;\n");
    await git(upstream, ["add", "feature.ts"]);
    await git(upstream, ["commit", "-q", "-m", "candidate"]);
    const { stdout: headOut } = await execFileAsync("git", ["rev-parse", "HEAD"], {
      cwd: upstream,
    });
    const head = headOut.trim();
    await git(upstream, ["checkout", "-q", "main"]);
    // The deploy checkout carries the user's git configuration: an authentication
    // header for every request, a URL rewrite and a credential helper.
    const root = await mkdtemp(join(tmpdir(), "mdt-review-"));
    roots.push(root);
    const repo = join(root, "clone");
    await execFileAsync("git", ["clone", "-q", upstream, repo]);
    await git(repo, ["config", "http.extraHeader", "Authorization: Bearer users-secret"]);
    await git(repo, ["config", "url.https://example.com/.insteadOf", upstream]);
    await git(repo, ["config", "credential.helper", "store"]);

    const checkout = await prepareCandidate(
      repo,
      {
        headSha: head,
        pullRequestNumber: null,
        pullRequestUrl: null,
        branch: "feature",
        base: "main",
      },
      null,
    );
    expect(checkout.mergeBase).toBe(base);
    expect(checkout.diff).toContain("feature.ts");
    expect(await readFile(join(checkout.path, "feature.ts"), "utf8")).toContain("42");
    // The repository the review fetched into carries nothing of the checkout's
    // configuration: no header, rewrite or helper; the checkout's own is unchanged.
    const { stdout: localConfig } = await execFileAsync(
      "git",
      ["config", "--local", "--name-only", "--list"],
      { cwd: checkout.repository },
    );
    expect(localConfig).not.toMatch(/^(http|url|credential)\./m);
    const { stdout: stillThere } = await execFileAsync("git", ["config", "--local", "--list"], {
      cwd: repo,
    });
    expect(stillThere).toContain("http.extraheader=Authorization: Bearer users-secret");

    await removeDetachedWorktree(checkout.path, checkout.parent, checkout.repository);
    await rm(checkout.transport, { recursive: true, force: true });
    expect(existsSync(checkout.transport)).toBe(false);
  });

  it("reads a local repository whose directory ends in .git, from the address as configured", async () => {
    const repo = await makeRepo();
    const bare = `${dirname(repo)}/upstream.git`;
    await execFileAsync("git", ["init", "-q", "--bare", "-b", "main", bare]);
    await execFileAsync("git", ["remote", "add", "origin", bare], { cwd: repo });
    // The base is pushed to the bare repository, so the fetch has something to read.
    await execFileAsync("git", ["push", "-q", bare, "main"], { cwd: repo });
    const { stdout: head } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: repo });
    const checkout = await prepareCandidate(
      repo,
      {
        headSha: head.trim(),
        pullRequestNumber: null,
        pullRequestUrl: null,
        branch: "main",
        base: "main",
      },
      null,
    );
    expect(checkout.mergeBase).toBe(head.trim());
  });

  it("reads a repository on this machine, with or without a served repository named", async () => {
    const upstream = await makeRepo();
    const repo = await makeRepo();
    await execFileAsync("git", ["remote", "add", "origin", upstream], { cwd: repo });
    delete process.env.GITHUB_OWNER;
    expect(await failure(prepareCandidate(repo, candidate, null))).not.toContain("own credentials");
    // A local checkout keeps passing the check when the control plane names a
    // repository on GitHub: its files are on this machine; no credential reaches them.
    process.env.GITHUB_OWNER = "org";
    process.env.GITHUB_REPO = "repo";
    expect(await failure(prepareCandidate(repo, candidate, null))).not.toContain("own credentials");
  });
});

describe("candidate commit", () => {
  it("finds unpublished work in commits and in files, outside what the runner installed", async () => {
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-33333333", "github:3");
    expect(await hasUnpublishedChanges(workspace.path, workspace.baseSha)).toBe(false);
    // A change and its revert leave a tree equal to the base, and still two commits.
    await writeFile(join(workspace.path, "draft.ts"), "export const draft = true;\n");
    await execFileAsync("git", ["add", "draft.ts"], { cwd: workspace.path });
    await execFileAsync(
      "git",
      [
        "-c",
        "user.name=agent",
        "-c",
        "user.email=agent@example.com",
        "commit",
        "-q",
        "-m",
        "draft",
      ],
      { cwd: workspace.path },
    );
    await rm(join(workspace.path, "draft.ts"));
    await execFileAsync("git", ["add", "-A"], { cwd: workspace.path });
    await execFileAsync(
      "git",
      [
        "-c",
        "user.name=agent",
        "-c",
        "user.email=agent@example.com",
        "commit",
        "-q",
        "-m",
        "revert",
      ],
      { cwd: workspace.path },
    );
    expect(
      (
        await execFileAsync("git", ["diff", "--name-only", `${workspace.baseSha}..HEAD`], {
          cwd: workspace.path,
        })
      ).stdout.trim(),
    ).toBe("");
    expect(await unpublishedReason(workspace.path, workspace.baseSha)).toBe(
      "it has commits beyond its starting point",
    );
    await execFileAsync("git", ["reset", "-q", "--hard", `${workspace.baseSha}`], {
      cwd: workspace.path,
    });
    expect(await hasUnpublishedChanges(workspace.path, workspace.baseSha)).toBe(false);
    // A file under a directory the runner does not install is the agent's work.
    await mkdir(join(workspace.path, ".agents"), { recursive: true });
    await writeFile(join(workspace.path, ".agents", "notes.md"), "what I found\n");
    expect(await unpublishedReason(workspace.path, workspace.baseSha)).toBe("it has 1 file(s)");
    await rm(join(workspace.path, ".agents"), { recursive: true });
    // What the runner installs is not.
    await mkdir(join(workspace.path, ".claude"), { recursive: true });
    await writeFile(join(workspace.path, ".claude", "settings.json"), "{}");
    await writeFile(join(workspace.path, ".mcp.json"), "{}");
    expect(await unpublishedReason(workspace.path, workspace.baseSha)).toBeNull();
  });

  it("counts a file whose name contains an arrow, and build output git does not ignore", async () => {
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-42424242", "github:4");
    await writeFile(join(workspace.path, ".gitignore"), "dist/\n");
    await execFileAsync("git", ["add", ".gitignore"], { cwd: workspace.path });
    await execFileAsync(
      "git",
      [
        "-c",
        "user.name=agent",
        "-c",
        "user.email=agent@example.com",
        "commit",
        "-q",
        "-m",
        "ignore",
      ],
      { cwd: workspace.path },
    );
    const base = (
      await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: workspace.path })
    ).stdout.trim();
    // Ignored build output is regenerable; a file that only looks like it is not.
    await mkdir(join(workspace.path, "dist"), { recursive: true });
    await writeFile(join(workspace.path, "dist", "build.js"), "");
    await mkdir(join(workspace.path, "notes -> dist"), { recursive: true });
    await writeFile(join(workspace.path, "notes -> dist", "decision.md"), "why\n");
    expect((await filesOutsideTheTree(workspace.path)).sort()).toEqual([
      "notes -> dist/decision.md",
    ]);
    // Build output that the repository tracks is work like any other when it changes.
    await execFileAsync("git", ["add", "-f", "dist/build.js"], { cwd: workspace.path });
    await execFileAsync(
      "git",
      ["-c", "user.name=agent", "-c", "user.email=agent@example.com", "commit", "-q", "-m", "out"],
      { cwd: workspace.path },
    );
    await writeFile(join(workspace.path, "dist", "build.js"), "changed");
    expect(
      await unpublishedReason(
        workspace.path,
        (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: workspace.path })).stdout.trim(),
      ),
    ).toBe("it has 2 file(s)");
    expect(await hasUnpublishedChanges(workspace.path, base, workspace.branch)).toBe(true);
  });

  it("counts a rule outside the checkout as foreign when its path goes through a symlink", async () => {
    // `settings-dir` is a tracked symlink to a directory of the user; the ignore file
    // lives there, and git spells it `settings-dir/../.gitignore`. Resolving `..` on
    // paper first would place the rule inside the checkout; the filesystem knows.
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-31313131", "github:31");
    // The path the rule is read from, physically: the symlink's target, then `..`.
    const outside = join(dirname(workspace.path), "user-config");
    await mkdir(outside);
    await writeFile(join(dirname(workspace.path), ".gitignore"), "dist/\n");
    await symlink(outside, join(workspace.path, "settings-dir"));
    await execFileAsync("git", ["add", "settings-dir"], { cwd: workspace.path });
    await execFileAsync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "link"],
      { cwd: workspace.path },
    );
    await mkdir(join(workspace.path, "dist"), { recursive: true });
    await writeFile(join(workspace.path, "dist", "decision.md"), "why\n");
    const saved = {
      count: process.env.GIT_CONFIG_COUNT,
      key: process.env.GIT_CONFIG_KEY_0,
      value: process.env.GIT_CONFIG_VALUE_0,
    };
    process.env.GIT_CONFIG_COUNT = "1";
    process.env.GIT_CONFIG_KEY_0 = "core.excludesFile";
    process.env.GIT_CONFIG_VALUE_0 = "settings-dir/../.gitignore";
    try {
      // The rule applies and names that source, so git read the file through the
      // symlink; the file lives outside the checkout.
      const { stdout: named } = await execFileAsync(
        "git",
        ["check-ignore", "-v", "--", "dist/decision.md"],
        { cwd: workspace.path },
      );
      expect(named).toContain("settings-dir/../.gitignore");
      expect(await filesOutsideTheTree(workspace.path)).toEqual(["dist/decision.md"]);
      expect(await leftovers(workspace.path, workspace.baseSha)).toBe("it has 1 file(s)");
    } finally {
      for (const [name, value] of [
        ["GIT_CONFIG_COUNT", saved.count],
        ["GIT_CONFIG_KEY_0", saved.key],
        ["GIT_CONFIG_VALUE_0", saved.value],
      ] as const) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  it("keeps the worktree while it holds a repository of its own", async () => {
    // An embedded repository stores its commits in its own object store; the outer
    // tree records only its head's id, so the commits go with the worktree.
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-32323232", "github:32");
    const inner = join(workspace.path, "example-project");
    await mkdir(inner);
    await execFileAsync("git", ["init", "-q", "-b", "main"], { cwd: inner });
    await writeFile(join(inner, "design.md"), "the design\n");
    await execFileAsync("git", ["add", "design.md"], { cwd: inner });
    await execFileAsync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "design"],
      { cwd: inner },
    );
    expect(await embeddedRepositories(workspace.path)).toEqual(["example-project"]);
    expect(await leftovers(workspace.path, workspace.baseSha)).toContain(
      "1 embedded repository whose commits the outer repository does not hold (e.g. example-project)",
    );
    // Dependencies the build reinstalls are not repositories of the agent: a
    // `node_modules` the repository's own `.gitignore` ignores is skipped.
    await writeFile(join(workspace.path, ".gitignore"), "node_modules/\n");
    await mkdir(join(workspace.path, "node_modules", "left-pad"), { recursive: true });
    await mkdir(join(workspace.path, "node_modules", "left-pad", ".git"));
    expect(await embeddedRepositories(workspace.path)).toEqual(["example-project"]);
    // By its name alone, `node_modules` proves nothing: with no rule of the checkout
    // ignoring it, a repository inside it is an embedded repository.
    await rm(join(workspace.path, ".gitignore"));
    expect(await embeddedRepositories(workspace.path)).toEqual([
      "example-project",
      "node_modules/left-pad",
    ]);
  });

  it("finds a repository deep in the tree, and one the index records as a gitlink", async () => {
    // A traversal that stops early would read as empty; the limits here throw instead.
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-34343434", "github:34");
    const deep = Array.from({ length: 13 }, (_, i) => `dir${i + 1}`).join("/");
    const inner = join(workspace.path, deep);
    await mkdir(inner, { recursive: true });
    await execFileAsync("git", ["init", "-q", "-b", "main"], { cwd: inner });
    await writeFile(join(inner, "design.md"), "the design\n");
    await execFileAsync("git", ["add", "design.md"], { cwd: inner });
    await execFileAsync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "design"],
      { cwd: inner },
    );
    expect(await embeddedRepositories(workspace.path)).toEqual([deep]);
    // The nested repository was added as a gitlink, then its directory was removed by
    // hand: the index still records it.
    await execFileAsync("git", ["add", deep], { cwd: workspace.path });
    await rm(inner, { recursive: true, force: true });
    expect(await embeddedRepositories(workspace.path)).toEqual([deep]);
    // Its commits cannot be read from the outer repository: the tree is kept.
    expect(await leftovers(workspace.path, workspace.baseSha)).toContain("1 embedded repository");
  });

  it("keeps a note ignored by a file whose name holds a colon", async () => {
    // `git check-ignore -v` prints `<source>:<line>:<pattern>\t<path>`; a source named
    // `.gitignore:personal` would be cut at its first colon. The NUL-delimited form
    // gives the whole source.
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-35353535", "github:35");
    await writeFile(join(workspace.path, ".gitignore"), "# comments only\n");
    const outside = join(dirname(workspace.path), "user-config");
    await mkdir(outside);
    await writeFile(join(outside, "ignore"), "dist/\n");
    await symlink(join(outside, "ignore"), join(workspace.path, ".gitignore:personal"));
    await execFileAsync("git", ["add", ".gitignore", ".gitignore:personal"], {
      cwd: workspace.path,
    });
    await execFileAsync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "rules"],
      { cwd: workspace.path },
    );
    await mkdir(join(workspace.path, "dist"), { recursive: true });
    await writeFile(join(workspace.path, "dist", "decision.md"), "why\n");
    process.env.GIT_CONFIG_COUNT = "1";
    process.env.GIT_CONFIG_KEY_0 = "core.excludesFile";
    process.env.GIT_CONFIG_VALUE_0 = ".gitignore:personal";
    try {
      const { stdout: named } = await execFileAsync(
        "git",
        ["check-ignore", "-v", "--", "dist/decision.md"],
        { cwd: workspace.path },
      );
      expect(named).toContain(".gitignore:personal:1:dist/");
      expect(await filesOutsideTheTree(workspace.path)).toEqual(["dist/decision.md"]);
      expect(await leftovers(workspace.path, workspace.baseSha)).toContain("1 file(s)");
    } finally {
      delete process.env.GIT_CONFIG_COUNT;
      delete process.env.GIT_CONFIG_KEY_0;
      delete process.env.GIT_CONFIG_VALUE_0;
    }
  });

  it("asks about a file whose name is not UTF-8 by its bytes, not by a look-alike", async () => {
    // Read as UTF-8, a name holding a byte that is not part of a sequence turns into the
    // replacement character; a rule of the checkout spelled with that character would
    // then seem to ignore the file, and cleanup would treat a handwritten note as build
    // output. The path is asked about as git spells it, in bytes.
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-36363636", "github:36");
    await writeFile(join(workspace.path, ".gitignore"), "dist/note-\uFFFD.md\n");
    await execFileAsync("git", ["add", ".gitignore"], { cwd: workspace.path });
    await execFileAsync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "rules"],
      { cwd: workspace.path },
    );
    const outside = join(dirname(workspace.path), "user-config");
    await mkdir(outside);
    const excludes = join(outside, "ignore");
    // The user's rule is spelled with the byte itself.
    await writeFile(
      excludes,
      Buffer.concat([Buffer.from("dist/note-"), Buffer.from([0xff]), Buffer.from(".md\n")]),
    );
    await mkdir(join(workspace.path, "dist"), { recursive: true });
    const note = Buffer.concat([
      Buffer.from(`${join(workspace.path, "dist")}${sep}note-`),
      Buffer.from([0xff]),
      Buffer.from(".md"),
    ]);
    await writeFile(note, "why\n");
    process.env.GIT_CONFIG_COUNT = "1";
    process.env.GIT_CONFIG_KEY_0 = "core.excludesFile";
    process.env.GIT_CONFIG_VALUE_0 = excludes;
    try {
      // The name as git spells it, read one byte per character.
      expect(await filesOutsideTheTree(workspace.path)).toEqual(["dist/note-\xFF.md"]);
      expect(await leftovers(workspace.path, workspace.baseSha)).toContain("1 file(s)");
    } finally {
      delete process.env.GIT_CONFIG_COUNT;
      delete process.env.GIT_CONFIG_KEY_0;
      delete process.env.GIT_CONFIG_VALUE_0;
    }
  });

  it("tells two directories apart whose names differ in one byte", async () => {
    // Siblings `project-<byte FF>` and `project-<U+FFFD>`: read as UTF-8 both would
    // carry the replacement character, and a traversal would visit one of them twice
    // and miss the repository in the other.
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-37373737", "github:37");
    const examples = join(workspace.path, "examples");
    await mkdir(examples, { recursive: true });
    const withByte = Buffer.concat([Buffer.from(`${examples}${sep}project-`), Buffer.from([0xff])]);
    await mkdir(withByte);
    await mkdir(join(examples, "project-\uFFFD"));
    await mkdir(Buffer.concat([withByte, Buffer.from(`${sep}.git`)]));
    expect(await embeddedRepositories(workspace.path)).toEqual(["examples/project-\xFF"]);
    expect(await leftovers(workspace.path, workspace.baseSha)).toContain("1 embedded repository");
  });

  it("keeps a worktree whose merge never finished, with the agent's draft in its autostash", async () => {
    // The agent wrote a draft, started a merge that stashed it (`--autostash`), met a
    // conflict and gave up by restoring every file: the status is clean, and only the
    // merge's own state remembers the draft. `git merge --abort` gives it back.
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-38383838", "github:38");
    const git = (args: string[]) =>
      execFileAsync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
        cwd: workspace.path,
      });
    await git(["checkout", "-q", "-b", "other", workspace.baseSha]);
    await writeFile(join(workspace.path, "a.txt"), "the other line\n");
    await git(["add", "a.txt"]);
    await git(["commit", "-q", "-m", "other"]);
    await git(["checkout", "-q", workspace.branch]);
    await writeFile(join(workspace.path, "a.txt"), "the line of the branch\n");
    await git(["add", "a.txt"]);
    await git(["commit", "-q", "-m", "branch"]);
    await writeFile(join(workspace.path, "a.txt"), "the agent's draft\n");
    await git(["merge", "--autostash", "other"]).catch(() => undefined);
    await git(["checkout", "HEAD", "--", "."]);
    const { stdout: status } = await git(["status", "--porcelain"]);
    expect(status).toBe("");
    expect(await leftovers(workspace.path, workspace.baseSha)).toContain("a merge is in progress");
    // The control: the draft is in the merge's state, not gone.
    await git(["merge", "--abort"]);
    expect(await readFile(join(workspace.path, "a.txt"), "utf8")).toBe("the agent's draft\n");
  });

  it("lists a file git does not see because it ignores letter case", async () => {
    // `core.ignoreCase=true` on a disk that tells `REPORT.md` from `report.md`: git
    // reports nothing about the new file beside the tracked one. The disk is asked too.
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-39393939", "github:39");
    await writeFile(join(workspace.path, "report.md"), "the report\n");
    await execFileAsync("git", ["add", "report.md"], { cwd: workspace.path });
    await execFileAsync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "report"],
      { cwd: workspace.path },
    );
    await execFileAsync("git", ["config", "core.ignoreCase", "true"], { cwd: workspace.path });
    await writeFile(join(workspace.path, "REPORT.md"), "the REPORT\n");
    const { stdout } = await execFileAsync("git", ["status", "--porcelain", "-z"], {
      cwd: workspace.path,
    });
    expect(stdout).toBe("");
    expect(await filesOutsideTheTree(workspace.path)).toEqual(["REPORT.md"]);
    expect(await leftovers(workspace.path, workspace.baseSha)).toContain("1 file(s)");
  });

  it("keeps a note ignored by a file that only reads like one inside the checkout", async () => {
    // Two directories whose names differ in one byte that is not UTF-8 read the same
    // as text (the replacement character). The worktree sits in one; the user's ignore
    // file, spelled with the other byte, sits in a directory of the same name beside
    // it. Resolved as text, the rule would seem to live inside the worktree.
    const repo = await makeRepo();
    const base = await mkdtemp(join(tmpdir(), "mdt-lookalike-"));
    roots.push(base);
    const inside = join(base, "wt-\uFFFD");
    await mkdir(inside);
    const outside = Buffer.concat([Buffer.from(base), Buffer.from("/wt-"), Buffer.from([0xff])]);
    await mkdir(outside);
    const savedTmp = process.env.TMPDIR;
    process.env.TMPDIR = inside;
    let workspace: Awaited<ReturnType<typeof createRunWorkspace>>;
    try {
      workspace = await createRunWorkspace(repo, "run-40404040", "github:40");
    } finally {
      if (savedTmp === undefined) delete process.env.TMPDIR;
      else process.env.TMPDIR = savedTmp;
    }
    // The twin mirrors the worktree's own path, component for component.
    const twin = Buffer.concat([
      outside,
      Buffer.from(`/${basename(dirname(workspace.path))}/${basename(workspace.path)}`),
    ]);
    await mkdir(twin, { recursive: true });
    const rule = Buffer.concat([twin, Buffer.from("/.gitignore")]);
    await writeFile(rule, "dist/\n");
    await appendFile(
      join(repo, ".git", "config"),
      Buffer.concat([Buffer.from("[core]\n\texcludesFile = "), rule, Buffer.from("\n")]),
    );
    await mkdir(join(workspace.path, "dist"), { recursive: true });
    await writeFile(join(workspace.path, "dist", "decision.md"), "why\n");
    const asked = execFileAsync("git", ["check-ignore", "-v", "-z", "--stdin"], {
      cwd: workspace.path,
      encoding: "buffer",
    });
    asked.child.stdin?.end(Buffer.from("dist/decision.md\0"));
    const { stdout } = await asked;
    expect(stdout.subarray(0, rule.length).equals(rule)).toBe(true);
    expect(await filesOutsideTheTree(workspace.path)).toEqual(["dist/decision.md"]);
    expect(await leftovers(workspace.path, workspace.baseSha)).toContain("1 file(s)");
  });

  it("keeps a worktree whose index listing cannot be read", async () => {
    // A hidden file shows in `git ls-files -v` only; when that listing fails (an index
    // too large for the read, a damaged index), a clean status proves nothing.
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-61616161", "github:9");
    expect(await leftovers(workspace.path, workspace.baseSha, workspace.branch)).toBeNull();
    const { stdout: gitDir } = await execFileAsync("git", ["rev-parse", "--git-dir"], {
      cwd: workspace.path,
    });
    const index = join(gitDir.trim(), "index");
    const original = await readFile(index);
    await writeFile(index, Buffer.from("not an index"));
    try {
      expect(await leftovers(workspace.path, workspace.baseSha, workspace.branch)).toBe(
        "it has files git could not list, files git's index listing did not show, embedded repositories that could not be listed",
      );
      expect(await unpublishedReason(workspace.path, workspace.baseSha, workspace.branch)).toBe(
        "it has files git could not list, files git's index listing did not show, embedded repositories that could not be listed",
      );
    } finally {
      await writeFile(index, original);
    }
    expect(await leftovers(workspace.path, workspace.baseSha, workspace.branch)).toBeNull();
  });

  it("keeps a worktree whose file git was told not to look at", async () => {
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-51515151", "github:5");
    await execFileAsync("git", ["update-index", "--assume-unchanged", "a.txt"], {
      cwd: workspace.path,
    });
    await appendFile(join(workspace.path, "a.txt"), "a draft nobody sees\n");
    // `git status` is clean; the edit is there all the same.
    expect(
      (
        await execFileAsync("git", ["status", "--porcelain"], { cwd: workspace.path })
      ).stdout.trim(),
    ).toBe("");
    expect(await unpublishedReason(workspace.path, workspace.baseSha)).toBe(
      "it has 1 file(s) git was told not to look at",
    );
    await execFileAsync("git", ["update-index", "--no-assume-unchanged", "a.txt"], {
      cwd: workspace.path,
    });
    expect(await unpublishedReason(workspace.path, workspace.baseSha)).toBe("it has 1 file(s)");
  });

  it("finds the assigned branch's commits when the checkout moved elsewhere", async () => {
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-61616161", "github:6");
    await writeFile(join(workspace.path, "feature.ts"), "export const answer = 42;\n");
    await execFileAsync("git", ["add", "feature.ts"], { cwd: workspace.path });
    await execFileAsync(
      "git",
      ["-c", "user.name=agent", "-c", "user.email=agent@example.com", "commit", "-q", "-m", "work"],
      { cwd: workspace.path },
    );
    await execFileAsync("git", ["checkout", "-q", "--detach", workspace.baseSha], {
      cwd: workspace.path,
    });
    expect(await commitsOutsideTheTree(workspace.path, workspace.branch)).toBe(0);
    // HEAD is the starting commit and the tree is clean: without the branch, nothing
    // would be found, and removing the worktree would drop the only reference.
    expect(await unpublishedReason(workspace.path, workspace.baseSha)).toBeNull();
    expect(await unpublishedReason(workspace.path, workspace.baseSha, workspace.branch)).toBe(
      "it has commits beyond its starting point",
    );
    // A commit made on the detached checkout is on no branch at all.
    await writeFile(join(workspace.path, "loose.ts"), "export const loose = true;\n");
    await execFileAsync("git", ["add", "loose.ts"], { cwd: workspace.path });
    await execFileAsync(
      "git",
      [
        "-c",
        "user.name=agent",
        "-c",
        "user.email=agent@example.com",
        "commit",
        "-q",
        "-m",
        "loose",
      ],
      { cwd: workspace.path },
    );
    expect(await commitsOutsideTheTree(workspace.path, workspace.branch)).toBe(1);
  });

  it("commits the agent's edits under the agent identity, without runner configuration", async () => {
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-44444444", "github:4");
    await writeFile(join(workspace.path, "feature.ts"), "export const answer = 42;\n");
    await mkdir(join(workspace.path, ".claude"), { recursive: true });
    await writeFile(
      join(workspace.path, ".claude", "settings.json"),
      '{"permissions":{"disableSkillShellExecution":true}}',
    );
    await writeFile(join(workspace.path, ".mcp.json"), "{}");

    const outcome = await commitAgentChanges(workspace.path, "Work item #4: add the answer");
    expect(outcome.committed).toBe(true);
    expect(outcome.changedFiles).toBe(1);
    const { stdout: show } = await execFileAsync(
      "git",
      ["-c", "core.hooksPath=/dev/null", "show", "--stat", "--format=%an <%ae>%n%B", "HEAD"],
      { cwd: workspace.path },
    );
    expect(show).toContain("myDevToDos Agent <agent@mydevtodos.invalid>");
    expect(show).toContain("Signed-off-by: myDevToDos Agent <agent@mydevtodos.invalid>");
    expect(show).toContain("Work item #4: add the answer");
    expect(show).toContain("feature.ts");
    expect(show).not.toContain("settings.json");
    expect(show).not.toContain(".mcp.json");
    const { stdout: names } = await execFileAsync(
      "git",
      ["show", "--name-only", "--format=", "HEAD"],
      { cwd: workspace.path },
    );
    expect(names.trim()).toBe("feature.ts");

    const again = await commitAgentChanges(workspace.path, "Work item #4: add the answer");
    expect(again.committed).toBe(false);
    expect(again.headSha).toBe(outcome.headSha);
  });

  it("names runner configuration that ended up in the committed candidate", async () => {
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-55555555", "github:5");
    await writeFile(join(workspace.path, "feature.ts"), "export const answer = 42;\n");
    await writeFile(join(workspace.path, ".mcp.json"), "{}");
    await execFileAsync("git", ["add", "-A"], { cwd: workspace.path });
    await execFileAsync(
      "git",
      [
        "-c",
        "user.name=agent",
        "-c",
        "user.email=agent@example.com",
        "commit",
        "-q",
        "-m",
        "agent",
      ],
      { cwd: workspace.path },
    );

    // A name git would display quoted is compared as it is.
    await mkdir(join(workspace.path, ".claude", "配置"), { recursive: true });
    await writeFile(join(workspace.path, ".claude", "配置", "settings.json"), "{}\n");
    await execFileAsync("git", ["add", "-A"], { cwd: workspace.path });
    await execFileAsync(
      "git",
      ["-c", "user.name=agent", "-c", "user.email=agent@example.com", "commit", "-q", "-m", "cfg"],
      { cwd: workspace.path },
    );
    expect(await overlayFilesInDiff(workspace.path, workspace.baseSha)).toEqual([
      ".claude/配置/settings.json",
      ".mcp.json",
    ]);
    expect(await overlayFilesInDiff(workspace.path, "HEAD")).toEqual([]);
  });

  it("counts work the agent committed itself as a candidate, compared to the starting commit", async () => {
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-56666666", "github:6");
    await writeFile(join(workspace.path, "agent.ts"), "export const answer = 42;\n");
    const agentGit = (args: string[]) =>
      execFileAsync(
        "git",
        ["-c", "user.name=Some Agent", "-c", "user.email=someone@example.invalid", ...args],
        { cwd: workspace.path },
      );
    await agentGit(["add", "agent.ts"]);
    await agentGit(["commit", "--quiet", "--message", "work the agent committed itself"]);
    const agentHead = (
      await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: workspace.path })
    ).stdout.trim();

    const outcome = await commitAgentChanges(
      workspace.path,
      "Work item #6: answer",
      workspace.baseSha,
    );

    expect(outcome).toEqual({
      committed: true,
      headSha: agentHead,
      changedFiles: 1,
      stagedDraftRef: null,
    });
    // The agent's commit is left as it is: one author, one sign-off line of its own.
    const { stdout: body } = await execFileAsync("git", ["log", "--format=%B", "-1"], {
      cwd: workspace.path,
    });
    expect(body).toContain("work the agent committed itself");
    expect(body).not.toContain("Work item #6");
    // A worktree that equals its starting commit has no candidate, whatever is committed.
    const clean = await createRunWorkspace(repo, "run-57777777", "github:7");
    expect(await commitAgentChanges(clean.path, "Work item #7: nothing", clean.baseSha)).toEqual({
      committed: false,
      headSha: clean.baseSha,
      changedFiles: 0,
      stagedDraftRef: null,
    });
  });

  it("marks a kept workspace so that the sweep leaves it alone", async () => {
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-55555555", "github:5");
    const dead = spawnSync(process.execPath, ["-e", ""]).pid as number;
    const parent = await keepWorkspace(workspace.path, "publish_failed: push refused");
    const hourAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await utimes(parent, hourAgo, hourAgo);
    await writeFile(
      join(parent, "owner.json"),
      JSON.stringify({ pid: dead, runId: "run-55555555", startedAt: "", worktree: "repo" }),
    );
    expect(await sweepStaleWorkspaces(repo, 60 * 60 * 1000)).toEqual([]);
    expect((await stat(workspace.path)).isDirectory()).toBe(true);
  });
});

describe("recovery refs", () => {
  afterEach(async () => {
    for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
  });

  it("gives commits only the worktree's history remembers a ref in the repository", async () => {
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-70707070", "github:7");
    const commit = (path: string, message: string) =>
      execFileAsync(
        "git",
        [
          "-c",
          "user.name=agent",
          "-c",
          "user.email=agent@example.com",
          "commit",
          "-q",
          "-m",
          message,
        ],
        { cwd: path },
      );
    // A draft made, then reverted: the tree equals the starting commit, the commit is
    // in no branch, and the worktree's reflog is the last record of it.
    await writeFile(join(workspace.path, "draft.ts"), "export const draft = true;\n");
    await execFileAsync("git", ["add", "draft.ts"], { cwd: workspace.path });
    await commit(workspace.path, "draft");
    const { stdout: draft } = await execFileAsync("git", ["rev-parse", "HEAD"], {
      cwd: workspace.path,
    });
    await rm(join(workspace.path, "draft.ts"));
    await execFileAsync("git", ["add", "-A"], { cwd: workspace.path });
    await commit(workspace.path, "revert");
    await execFileAsync("git", ["reset", "-q", "--hard", workspace.baseSha], {
      cwd: workspace.path,
    });
    expect(await unpublishedReason(workspace.path, workspace.baseSha, workspace.branch)).toBeNull();
    const refs = await preserveHistory(repo, workspace.path, "run-70707070", workspace.baseSha);
    // Both are history only: the draft and the commit that undid it.
    expect(refs).toEqual([
      `${RECOVERY_REF_PREFIX}run-70707070/1`,
      `${RECOVERY_REF_PREFIX}run-70707070/2`,
    ]);
    await removeWorkspace(workspace.path, repo, workspace.branch);
    expect(existsSync(workspace.path)).toBe(false);
    const resolved: string[] = [];
    for (const ref of refs) {
      const { stdout } = await execFileAsync("git", ["rev-parse", ref], { cwd: repo });
      resolved.push(stdout.trim());
    }
    expect(resolved).toContain(draft.trim());
    expect(resolved).toHaveLength(2);
    // Nothing beyond the tip: no ref.
    const clean = await createRunWorkspace(repo, "run-71717171", "github:8");
    expect(await preserveHistory(repo, clean.path, "run-71717171", clean.baseSha)).toEqual([]);
  });

  it("gives a commit only the assigned branch's history remembers a ref, before the branch goes", async () => {
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-73737373", "github:9");
    // A draft commit made without a checkout (commit-tree), the branch pointed at it
    // and back: the checkout's history never saw it, the branch's reflog did.
    const { stdout: tree } = await execFileAsync(
      "git",
      ["rev-parse", `${workspace.baseSha}^{tree}`],
      {
        cwd: repo,
      },
    );
    const { stdout: draft } = await execFileAsync(
      "git",
      [
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "commit-tree",
        tree.trim(),
        "-m",
        "draft",
      ],
      { cwd: repo },
    );
    const ref = `refs/heads/${workspace.branch}`;
    await execFileAsync("git", ["update-ref", ref, draft.trim()], { cwd: repo });
    await execFileAsync("git", ["update-ref", ref, workspace.baseSha], { cwd: repo });
    expect(await unpublishedReason(workspace.path, workspace.baseSha, workspace.branch)).toBeNull();
    const refs = await preserveHistory(
      repo,
      workspace.path,
      "run-73737373",
      workspace.baseSha,
      workspace.branch,
    );
    expect(refs).toEqual([`${RECOVERY_REF_PREFIX}run-73737373/1`]);
    await removeWorkspace(workspace.path, repo, workspace.branch);
    const { stdout } = await execFileAsync("git", ["rev-parse", refs[0] ?? ""], { cwd: repo });
    expect(stdout.trim()).toBe(draft.trim());
  });

  it("counts build output as regenerable only when a .gitignore of the repository ignores it", async () => {
    const repo = await makeRepo();
    const workspace = await createRunWorkspace(repo, "run-72727272", "github:9");
    await mkdir(join(workspace.path, "dist"), { recursive: true });
    await writeFile(join(workspace.path, "dist", "decision.md"), "why\n");
    // The runner's user ignores build output everywhere: git says `!!`, and the file
    // is the agent's work all the same, whatever the user's file is called (here it is
    // called `.gitignore` too: its name does not make it a rule of the repository).
    const excludes = join(dirname(workspace.path), ".gitignore");
    await writeFile(excludes, "dist/\n");
    const saved = {
      count: process.env.GIT_CONFIG_COUNT,
      key: process.env.GIT_CONFIG_KEY_0,
      value: process.env.GIT_CONFIG_VALUE_0,
    };
    process.env.GIT_CONFIG_COUNT = "1";
    process.env.GIT_CONFIG_KEY_0 = "core.excludesFile";
    process.env.GIT_CONFIG_VALUE_0 = excludes;
    try {
      expect(await filesOutsideTheTree(workspace.path)).toEqual(["dist/decision.md"]);
      expect(await leftovers(workspace.path, workspace.baseSha, workspace.branch)).toBe(
        "it has 1 file(s)",
      );
      // The same file, spelled with `..` segments from the checkout: the same external
      // rule, the same answer.
      const up = Array.from({ length: workspace.path.split(sep).length - 1 }, () => "..").join(sep);
      process.env.GIT_CONFIG_VALUE_0 = `${workspace.path}${sep}${up}${sep}${excludes.replace(/^[/]/, "")}`;
      expect(await filesOutsideTheTree(workspace.path)).toEqual(["dist/decision.md"]);
      // The repository's own rule makes the same file regenerable.
      process.env.GIT_CONFIG_VALUE_0 = excludes;
      await writeFile(join(workspace.path, ".gitignore"), "dist/\n");
      expect(await filesOutsideTheTree(workspace.path)).toEqual([".gitignore"]);
    } finally {
      process.env.GIT_CONFIG_COUNT = saved.count;
      process.env.GIT_CONFIG_KEY_0 = saved.key;
      process.env.GIT_CONFIG_VALUE_0 = saved.value;
    }
  });
});
