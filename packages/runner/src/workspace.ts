import { execFile } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const WORKTREE_PREFIX = "mdt-worktree-";

/** Worktrees younger than this may belong to a run in progress and are left alone. */
export const STALE_WORKSPACE_MS = 60 * 60 * 1000;

export type Workspace = {
  path: string;
  branch: string;
};

export async function createRunWorkspace(
  repoRoot: string,
  runId: string,
  itemId: string,
): Promise<Workspace> {
  const parent = await mkdtemp(join(tmpdir(), WORKTREE_PREFIX));
  const branch = `mdt/${itemId.replace(/[^a-zA-Z0-9_-]+/g, "-")}/${runId.slice(0, 8)}`;
  const worktreePath = join(parent, "repo");
  await execFileAsync("git", ["worktree", "add", "-B", branch, worktreePath, "HEAD"], {
    cwd: repoRoot,
  });
  return { path: worktreePath, branch };
}

/**
 * A detached checkout of one commit for a reviewer run (T1.16 acc #2). With
 * `readOnly`, every file and directory is made read-only for the session.
 */
export async function createDetachedWorktree(
  repoRoot: string,
  sha: string,
  options: { readOnly?: boolean } = {},
): Promise<{ path: string; parent: string }> {
  const parent = await mkdtemp(join(tmpdir(), WORKTREE_PREFIX));
  const worktreePath = join(parent, "repo");
  try {
    await execFileAsync("git", ["worktree", "add", "--detach", worktreePath, sha], {
      cwd: repoRoot,
    });
    if (options.readOnly) {
      await execFileAsync("chmod", ["-R", "a-w", worktreePath]);
    }
  } catch (error) {
    await rm(parent, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
  return { path: worktreePath, parent };
}

export async function removeDetachedWorktree(
  worktreePath: string,
  parent: string,
  repoRoot: string,
): Promise<void> {
  await execFileAsync("chmod", ["-R", "u+w", worktreePath]).catch(() => undefined);
  await execFileAsync("git", ["worktree", "remove", "--force", worktreePath], {
    cwd: repoRoot,
  }).catch(() => undefined);
  await rm(parent, { recursive: true, force: true }).catch(() => undefined);
}

export async function removeWorkspace(
  workspacePath: string,
  repoRoot: string,
  branch: string,
): Promise<void> {
  await execFileAsync("git", ["worktree", "remove", "--force", workspacePath], {
    cwd: repoRoot,
  }).catch(() => undefined);
  await rm(dirname(workspacePath), { recursive: true, force: true }).catch(() => undefined);
  await execFileAsync("git", ["branch", "-D", branch], { cwd: repoRoot }).catch(() => undefined);
}

/**
 * Removes worktrees left behind by runs whose runner died (T1.7 acceptance: a sweep on
 * runner start). Worktrees changed within `maxAgeMs` are skipped: they may be in use by
 * another runner process on the same host.
 */
export async function sweepStaleWorkspaces(
  repoRoot: string,
  maxAgeMs: number = STALE_WORKSPACE_MS,
  now: number = Date.now(),
): Promise<string[]> {
  const listed = await execFileAsync("git", ["worktree", "list", "--porcelain"], {
    cwd: repoRoot,
  }).catch(() => ({ stdout: "" }));
  const paths = listed.stdout
    .split("\n")
    .filter((line) => line.startsWith("worktree "))
    .map((line) => line.slice("worktree ".length).trim())
    .filter((path) => path.includes(`/${WORKTREE_PREFIX}`));
  const removed: string[] = [];
  for (const path of paths) {
    const parent = dirname(path);
    const info = await stat(parent).catch(() => null);
    if (info && now - info.mtimeMs < maxAgeMs) continue;
    await execFileAsync("chmod", ["-R", "u+w", path]).catch(() => undefined);
    await execFileAsync("git", ["worktree", "remove", "--force", path], {
      cwd: repoRoot,
    }).catch(() => undefined);
    await rm(parent, { recursive: true, force: true }).catch(() => undefined);
    removed.push(path);
  }
  return removed;
}
