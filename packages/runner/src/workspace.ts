import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { preserveHistory, unpublishedReason } from "./agent-commit.js";

const execFileAsync = promisify(execFile);

const WORKTREE_PREFIX = "mdt-worktree-";
/** mkdtemp appends six characters; only such directories are candidates for the sweep. */
const OWNED_PARENT_PATTERN = /^mdt-worktree-[A-Za-z0-9]{6}$/;
const OWNER_FILE = "owner.json";
/** Written next to a worktree that must survive: an operator removes it by hand. */
const KEEP_FILE = "keep";
const WORKTREE_DIR = "repo";

/** Worktrees younger than this may belong to a run in progress and are left alone. */
export const STALE_WORKSPACE_MS = 60 * 60 * 1000;

export type Workspace = {
  path: string;
  branch: string;
  /** The commit the worktree started from; changes on top of it are the agent's work. */
  baseSha: string;
};

type Owner = {
  pid: number;
  runId: string | null;
  startedAt: string;
  /** The repository the worktree belongs to: only that repository's runner sweeps it. */
  repoRoot?: string;
  /** The commit the worktree started from; commits on top of it are unpublished work. */
  baseSha?: string;
  /** The branch the run assigned; its commits beyond `baseSha` are unpublished work too. */
  branch?: string;
};

async function writeOwner(
  parent: string,
  runId: string | null,
  repoRoot: string,
  baseSha?: string,
  branch?: string,
): Promise<void> {
  // The worktree name is written for a person reading the file; the sweep never reads it.
  const owner: Owner & { worktree: string } = {
    pid: process.pid,
    runId,
    startedAt: new Date().toISOString(),
    repoRoot,
    baseSha,
    branch,
    worktree: WORKTREE_DIR,
  };
  await writeFile(join(parent, OWNER_FILE), JSON.stringify(owner), "utf8");
}

/**
 * Marks a workspace as kept. The sweep never removes a kept workspace, whatever the age
 * or the state of its owner. Returns the parent directory that holds the marker.
 */
export async function keepWorkspace(workspacePath: string, reason: string): Promise<string> {
  const parent = dirname(workspacePath);
  await writeFile(join(parent, KEEP_FILE), `${new Date().toISOString()} ${reason}\n`, "utf8");
  return parent;
}

export async function createRunWorkspace(
  repoRoot: string,
  runId: string,
  itemId: string,
): Promise<Workspace> {
  const parent = await mkdtemp(join(tmpdir(), WORKTREE_PREFIX));
  const branch = `mdt/${itemId.replace(/[^a-zA-Z0-9_-]+/g, "-")}/${runId.slice(0, 8)}`;
  const worktreePath = join(parent, WORKTREE_DIR);
  // The commit the worktree started from: everything on top of it is the agent's work.
  let baseSha = "";
  try {
    await execFileAsync("git", ["worktree", "add", "-B", branch, worktreePath, "HEAD"], {
      cwd: repoRoot,
    });
    const { stdout } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: worktreePath });
    baseSha = stdout.trim();
    await writeOwner(parent, runId, repoRoot, baseSha, branch);
  } catch (error) {
    await rm(parent, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
  return { path: worktreePath, branch, baseSha };
}

/**
 * A detached checkout of one commit for a reviewer run (T1.16 acc #2). The tree is
 * writable at this point: the caller installs its configuration first and then calls
 * `lockWorktree`, so a runner that does not own the files can still prepare the tree.
 */
export async function createDetachedWorktree(
  repoRoot: string,
  sha: string,
  runId: string | null = null,
): Promise<{ path: string; parent: string }> {
  const parent = await mkdtemp(join(tmpdir(), WORKTREE_PREFIX));
  const worktreePath = join(parent, WORKTREE_DIR);
  try {
    await execFileAsync("git", ["worktree", "add", "--detach", worktreePath, sha], {
      cwd: repoRoot,
    });
    await writeOwner(parent, runId, repoRoot, sha, undefined);
  } catch (error) {
    await rm(parent, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
  return { path: worktreePath, parent };
}

/** Makes every file of a prepared worktree read-only for the session that reads it. */
export async function lockWorktree(worktreePath: string): Promise<void> {
  await execFileAsync("chmod", ["-R", "a-w", worktreePath]);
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

function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process exists but belongs to another user.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

async function readOwner(parent: string): Promise<Owner | null> {
  try {
    const parsed = JSON.parse(await readFile(join(parent, OWNER_FILE), "utf8")) as Partial<Owner> &
      Record<string, unknown>;
    // Only the runner's own fields are read back; a path in the file is ignored.
    return typeof parsed.pid === "number"
      ? {
          pid: parsed.pid,
          runId: parsed.runId ?? null,
          startedAt: parsed.startedAt ?? "",
          repoRoot: typeof parsed.repoRoot === "string" ? parsed.repoRoot : undefined,
          baseSha: typeof parsed.baseSha === "string" ? parsed.baseSha : undefined,
          branch: typeof parsed.branch === "string" ? parsed.branch : undefined,
        }
      : null;
  } catch {
    return null;
  }
}

async function exists(path: string): Promise<boolean> {
  return stat(path)
    .then(() => true)
    .catch(() => false);
}

/**
 * Why a worktree holds work nobody has published, or null when it holds none: no
 * uncommitted change and no commit beyond the one it started from. The starting commit
 * is the one in the owner file, or, for owner files written before it was recorded,
 * the commit the repository itself is at.
 */
/** The commit a worktree started from, or null when the repository cannot say. */
async function startingCommit(
  repoRoot: string,
  baseSha: string | undefined,
): Promise<string | null> {
  if (baseSha) return baseSha;
  return execFileAsync("git", ["rev-parse", "HEAD"], { cwd: repoRoot })
    .then((result) => result.stdout.trim())
    .catch(() => null);
}

async function unpublishedWork(
  worktreePath: string,
  base: string,
  branch?: string,
): Promise<string | null> {
  // The same judgement as after a session: commits beyond the starting point count
  // whoever made them, and every file outside the runner's own configuration is work.
  return unpublishedReason(worktreePath, base, branch).catch(() => "its state cannot be read");
}

/**
 * Removes worktrees left behind by runs whose runner died (T1.7 acceptance: a sweep on
 * runner start). Only state that this runner provably owns is touched: a directory with
 * the exact prefix the runner creates, an owner file it wrote, an owner process that is
 * no longer running and an age past `maxAgeMs`. A kept workspace (marker file from a
 * failed publication) and anything without an owner file are never removed.
 */
export async function sweepStaleWorkspaces(
  repoRoot: string,
  maxAgeMs: number = STALE_WORKSPACE_MS,
  now: number = Date.now(),
  onKeep?: (path: string, reason: string) => void,
): Promise<string[]> {
  const entries = await readdir(tmpdir()).catch(() => [] as string[]);
  const removed: string[] = [];
  // The temporary directory is shared by every repository on this machine: a workspace
  // belongs to the repository named in its owner file and nothing else is touched.
  const root = await realpath(repoRoot).catch(() => repoRoot);
  for (const name of entries) {
    if (!OWNED_PARENT_PATTERN.test(name)) continue;
    const parent = join(tmpdir(), name);
    const owner = await readOwner(parent);
    // No owner file, or one written before the repository was recorded: not ours.
    if (!owner || owner.repoRoot !== root) continue;
    // Only the fixed worktree inside a directory the runner created is a candidate.
    // Nothing read from the owner file names a path.
    const path = join(parent, WORKTREE_DIR);
    if (await exists(join(parent, KEEP_FILE))) continue;
    const info = await stat(parent).catch(() => null);
    if (!info || now - info.mtimeMs < maxAgeMs) continue;
    if (pidAlive(owner.pid)) continue;
    // Ownership is not consent to discard what is inside. A worktree with uncommitted
    // changes, or with commits nobody published, holds work: it stays for a person.
    const base = await startingCommit(repoRoot, owner.baseSha);
    if (!base) {
      onKeep?.(path, "its starting commit is unknown");
      continue;
    }
    const reason = await unpublishedWork(path, base, owner.branch);
    if (reason) {
      onKeep?.(path, reason);
      continue;
    }
    // Commits only its history remembers get a ref in the repository first; when the
    // history cannot be read, the worktree stays.
    try {
      await preserveHistory(repoRoot, path, owner.runId ?? `sweep-${now}`, base, owner.branch);
    } catch (error) {
      onKeep?.(path, error instanceof Error ? error.message : String(error));
      continue;
    }
    await execFileAsync("chmod", ["-R", "u+w", path]).catch(() => undefined);
    await execFileAsync("git", ["worktree", "remove", "--force", path], {
      cwd: repoRoot,
    }).catch(() => undefined);
    // Git refused, or the directory is not this repository's worktree: it stays for a
    // person to look at. The runner never deletes a worktree directory itself.
    if (await exists(path)) continue;
    await rm(parent, { recursive: true, force: true }).catch(() => undefined);
    removed.push(path);
  }
  return removed;
}
