import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type Workspace = {
  path: string;
  branch: string;
};

export async function createRunWorkspace(
  repoRoot: string,
  runId: string,
  itemId: string,
): Promise<Workspace> {
  const parent = await mkdtemp(join(tmpdir(), "mdt-worktree-"));
  const branch = `mdt/${itemId.replace(/[^a-zA-Z0-9_-]+/g, "-")}/${runId.slice(0, 8)}`;
  const worktreePath = join(parent, "repo");
  await execFileAsync("git", ["worktree", "add", "-B", branch, worktreePath, "HEAD"], {
    cwd: repoRoot,
  });
  return { path: worktreePath, branch };
}

export async function removeWorkspace(
  workspacePath: string,
  repoRoot: string,
  branch: string,
): Promise<void> {
  await execFileAsync("git", ["worktree", "remove", "--force", workspacePath], {
    cwd: repoRoot,
  }).catch(() => undefined);
  await rm(workspacePath, { recursive: true, force: true }).catch(() => undefined);
  await execFileAsync("git", ["branch", "-D", branch], { cwd: repoRoot }).catch(() => undefined);
}
