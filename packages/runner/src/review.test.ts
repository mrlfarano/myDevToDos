import { execFile, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { commitAgentChanges, overlayFilesInDiff } from "./agent-commit.js";
import { buildAgentEnv } from "./execute-run.js";
import { anonymousGitEnv, gitAuthEnv, prBaseBranch } from "./github-publish.js";
import { prepareCandidate } from "./review-candidate.js";
import { buildReviewPrompt, parseVerdict } from "./review-prompt.js";
import { createRunWorkspace, keepWorkspace, sweepStaleWorkspaces } from "./workspace.js";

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
    await die(dirname(dirty.path));
    await die(dirname(committed.path));

    const held: string[] = [];
    expect(
      await sweepStaleWorkspaces(repo, 60 * 60 * 1000, Date.now(), (path, reason) =>
        held.push(`${path}: ${reason}`),
      ),
    ).toEqual([]);
    expect(held).toHaveLength(2);
    expect(held.join("\n")).toContain("it has uncommitted changes");
    expect(held.join("\n")).toContain("it has commits beyond its starting point");
    for (const path of [dirty.path, committed.path]) {
      expect((await stat(path)).isDirectory()).toBe(true);
    }

    // Once the work is gone, the worktree is what the sweep takes.
    await rm(join(dirty.path, "wip.ts"));
    await execFileAsync("git", ["reset", "-q", "--hard", "HEAD~1"], { cwd: committed.path });
    held.length = 0;
    expect(
      await sweepStaleWorkspaces(repo, 60 * 60 * 1000, Date.now(), (path) => held.push(path)),
    ).toEqual([dirty.path, committed.path].sort());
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
    // The served repository over HTTPS passes the check (the candidate commit is
    // simply not there, which is the next refusal).
    await execFileAsync("git", ["remote", "set-url", "origin", "https://github.com/org/repo"], {
      cwd: repo,
    });
    expect(await failure(prepareCandidate(repo, candidate, null))).not.toContain("own credentials");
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

    expect(await overlayFilesInDiff(workspace.path, workspace.baseSha)).toEqual([".mcp.json"]);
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

    expect(outcome).toEqual({ committed: true, headSha: agentHead, changedFiles: 1 });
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
