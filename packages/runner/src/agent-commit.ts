import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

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
  const changedFiles = staged.split("\n").filter(Boolean).length;
  if (changedFiles === 0) {
    const { stdout } = await git(["rev-parse", "HEAD"]);
    return { committed: false, headSha: stdout.trim(), changedFiles: 0 };
  }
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
  const { stdout } = await git(["rev-parse", "HEAD"]);
  return { committed: true, headSha: stdout.trim(), changedFiles };
}
