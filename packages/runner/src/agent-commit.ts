import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
/** Git runs with hooks disabled: a hook of the user's repository must not run here. */
const NO_HOOKS = ["-c", "core.hooksPath=/dev/null"];

/**
 * Whether the worktree holds work on top of the commit it started from, committed by
 * anyone or still uncommitted. Runner configuration (`.claude`, `.mcp.json`, `.codex`,
 * `.agents`) is not work.
 */
/**
 * Runner configuration that was committed on top of the starting commit. It is overlaid
 * into the worktree for the session and excluded from the runner's own commit; an agent
 * that staged it itself produced a candidate that must not be published as it is.
 */
const OVERLAY_PATHS = [".claude/", ".mcp.json", ".codex/", ".agents/"];
export async function overlayFilesInDiff(worktreePath: string, baseSha: string): Promise<string[]> {
  const { stdout } = await execFileAsync("git", ["diff", "--name-only", `${baseSha}..HEAD`], {
    cwd: worktreePath,
  });
  return stdout
    .split("\n")
    .filter((path) =>
      OVERLAY_PATHS.some((overlay) => path === overlay || path.startsWith(overlay)),
    );
}
/** What the runner installs into every worktree before a session; not the agent's work. */
const RUNNER_INSTALLED = [".claude", ".mcp.json"];
/**
 * Ignored output a command of the agent regenerates (dependencies and build results):
 * not kept, whatever else is true of the worktree. Every other ignored file is work:
 * a rule of the repository's `.gitignore` is not consent to delete what an agent wrote
 * there (`data/` is ignored in this repository and holds the board's database).
 */
const REGENERABLE_IGNORED = ["node_modules/", "dist/", "coverage/"];

/**
 * Files of the worktree that are not part of the committed tree: changed, added and
 * untracked files, and ignored files other than what the runner installs and what a
 * build regenerates. Read as NUL-delimited records, so that a path is a path whatever
 * it contains (a file named `notes -> dist/x` is not build output under `dist/`).
 */
export async function filesOutsideTheTree(worktreePath: string): Promise<string[]> {
  const { stdout } = await execFileAsync(
    "git",
    [
      ...NO_HOOKS,
      "status",
      "--porcelain",
      "-z",
      "--untracked-files=all",
      "--ignored",
      "--",
      ".",
      ...RUNNER_INSTALLED.map((path) => `:(exclude)${path}`),
    ],
    { cwd: worktreePath, maxBuffer: 16 * 1024 * 1024 },
  );
  const files: string[] = [];
  const records = stdout.split("\0");
  for (let i = 0; i < records.length; i += 1) {
    const record = records[i];
    if (record.length < 4) continue;
    const status = record.slice(0, 2);
    const path = record.slice(3);
    if (!path) continue;
    // A rename or copy record carries the previous path in the record that follows.
    if (status.includes("R") || status.includes("C")) i += 1;
    // Build output is regenerable when the repository's rules ignore it; a file under
    // `dist/` that git tracks or reports as new is work like any other.
    if (status === "!!" && REGENERABLE_IGNORED.some((prefix) => path.startsWith(prefix))) {
      continue;
    }
    files.push(path);
  }
  return files;
}

/**
 * Commits on no branch: commits at `HEAD` (or anywhere the checkout moved) that the
 * assigned branch does not contain, and would be lost with the worktree.
 */
export async function commitsOutsideTheTree(worktreePath: string, branch: string): Promise<number> {
  const branchRef = `refs/heads/${branch}`;
  const onBranch = await execFileAsync(
    "git",
    [...NO_HOOKS, "rev-list", "--count", `${branchRef}..HEAD`],
    { cwd: worktreePath, maxBuffer: 16 * 1024 * 1024 },
  ).catch(() => null);
  if (!onBranch) {
    // No such branch: everything at HEAD beyond the base is on no branch, but the base
    // is the caller's to judge; here nothing is known to be outside the tree.
    return 0;
  }
  return Number(onBranch.stdout.trim()) || 0;
}

/**
 * Entries git was told not to look at (`assume-unchanged`, `skip-worktree`): their
 * edits never appear in `git status`, so a clean status proves nothing about them.
 */
async function hiddenEntries(worktreePath: string): Promise<number> {
  const { stdout } = await execFileAsync("git", [...NO_HOOKS, "ls-files", "-v"], {
    cwd: worktreePath,
    maxBuffer: 16 * 1024 * 1024,
  });
  let count = 0;
  for (const line of stdout.split("\n")) {
    // Lowercase tag: assume-unchanged. `S`: skip-worktree.
    const tag = line.charAt(0);
    if (tag === "S" || (tag >= "a" && tag <= "z")) count += 1;
  }
  return count;
}

/**
 * Why the worktree holds unpublished work, or null when it holds none: commits beyond
 * the commit it started from, by whoever made them (a change and its revert are still
 * two commits), at HEAD or on the assigned branch (an agent that moved the checkout
 * elsewhere does not take its commits out of the tree); files git was told not to look
 * at; or files outside the tree (changed, untracked, or ignored by the repository's
 * rules) other than what the runner installed and what a build regenerates.
 */
export async function unpublishedReason(
  worktreePath: string,
  baseSha: string,
  branch?: string | null,
): Promise<string | null> {
  const git = (args: string[]) =>
    execFileAsync("git", [...NO_HOOKS, ...args], {
      cwd: worktreePath,
      maxBuffer: 16 * 1024 * 1024,
    });
  const ahead = async (range: string): Promise<number> =>
    Number(
      (await git(["rev-list", "--count", range]).catch(() => ({ stdout: "0" }))).stdout.trim(),
    ) || 0;
  if ((await ahead(`${baseSha}..HEAD`)) > 0) return "it has commits beyond its starting point";
  if (branch && (await ahead(`${baseSha}..refs/heads/${branch}`)) > 0) {
    return "it has commits beyond its starting point";
  }
  if ((await hiddenEntries(worktreePath).catch(() => 0)) > 0) {
    return "it has files git was told not to look at";
  }
  return (await filesOutsideTheTree(worktreePath)).length > 0 ? "it has uncommitted changes" : null;
}

/** Whether the worktree holds work on top of the commit it started from. */
export async function hasUnpublishedChanges(
  worktreePath: string,
  baseSha: string,
  branch?: string | null,
): Promise<boolean> {
  return (await unpublishedReason(worktreePath, baseSha, branch)) !== null;
}

/** Author of candidate commits made on behalf of an agent run. */
export const AGENT_AUTHOR = { name: "myDevToDos Agent", email: "agent@mydevtodos.invalid" };

/** Git hooks of the repository are not run for runner commands. */

export type CommitOutcome = {
  committed: boolean;
  headSha: string;
  changedFiles: number;
};

/**
 * Commits what the agent left uncommitted in its worktree. The candidate is then one
 * commit (or more, when the agent committed itself) on top of the base checkout, and
 * the draft pull request carries the work instead of dropping it with the worktree.
 *
 * Configuration the runner installed (`.claude`, `.mcp.json`) is never committed: it is
 * the runner's, not the candidate's. The commit carries a sign-off under the agent's own
 * identity, so the DCO check of a later pull request passes without naming a human.
 */
export async function commitAgentChanges(
  worktreePath: string,
  message: string,
  baseSha: string | null = null,
): Promise<CommitOutcome> {
  const git = (args: string[]) =>
    execFileAsync("git", [...NO_HOOKS, ...args], {
      cwd: worktreePath,
      maxBuffer: 16 * 1024 * 1024,
    });
  await git([
    "add",
    "-A",
    "--",
    ".",
    ":(exclude).claude",
    ":(exclude).mcp.json",
    ":(exclude).codex",
    ":(exclude).agents",
  ]);
  // Only what is staged counts: runner configuration stays untracked in the worktree.
  const { stdout: staged } = await git(["diff", "--cached", "--name-only"]);
  const uncommitted = staged.split("\n").filter(Boolean);
  if (uncommitted.length > 0) {
    const body = `${message}\n\nSigned-off-by: ${AGENT_AUTHOR.name} <${AGENT_AUTHOR.email}>`;
    await git([
      `-c`,
      `user.name=${AGENT_AUTHOR.name}`,
      `-c`,
      `user.email=${AGENT_AUTHOR.email}`,
      "commit",
      "--quiet",
      "--message",
      body,
    ]);
  }
  const { stdout } = await git(["rev-parse", "HEAD"]);
  const headSha = stdout.trim();
  // With the starting commit the candidate is everything on top of it, committed by the
  // runner or already by the agent: an agent that committed its work did produce a
  // candidate. Without it, only what the runner just committed counts.
  const changed =
    baseSha === null
      ? uncommitted
      : (await git(["diff", "--name-only", `${baseSha}..${headSha}`])).stdout
          .split("\n")
          .filter(Boolean);
  if (changed.length === 0) return { committed: false, headSha, changedFiles: 0 };
  return { committed: true, headSha, changedFiles: changed.length };
}
