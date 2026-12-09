import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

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
export async function hasUnpublishedChanges(
  worktreePath: string,
  baseSha: string,
): Promise<boolean> {
  const git = (args: string[]) =>
    execFileAsync("git", [...NO_HOOKS, ...args], {
      cwd: worktreePath,
      maxBuffer: 16 * 1024 * 1024,
    });
  const { stdout: committed } = await git(["diff", "--name-only", `${baseSha}..HEAD`]);
  if (committed.trim().length > 0) return true;
  const { stdout: status } = await git([
    "status",
    "--porcelain",
    "--untracked-files=all",
    "--",
    ".",
    ":(exclude).claude",
    ":(exclude).mcp.json",
    ":(exclude).codex",
    ":(exclude).agents",
  ]);
  return status.trim().length > 0;
}

/** Author of candidate commits made on behalf of an agent run. */
export const AGENT_AUTHOR = { name: "myDevToDos Agent", email: "agent@mydevtodos.invalid" };

/** Git hooks of the repository are not run for runner commands. */
const NO_HOOKS = ["-c", "core.hooksPath=/dev/null"];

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
