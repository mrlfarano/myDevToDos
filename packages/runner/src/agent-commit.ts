import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { lstat, readdir, readlink } from "node:fs/promises";
import { isAbsolute, sep } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
/** Git runs with hooks disabled: a hook of the user's repository must not run here. */
const NO_HOOKS = ["-c", "core.hooksPath=/dev/null"];
/** The operating system's realpath: it follows symlinks before it follows `..`. */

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
  // Names as git holds them, NUL-delimited: a quoted display form would not match a
  // literal directory name.
  const { stdout } = await execFileAsync("git", ["diff", "--name-only", "-z", `${baseSha}..HEAD`], {
    cwd: worktreePath,
  });
  return stdout
    .split("\0")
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
/**
 * Paths as git and the filesystem hold them: bytes. Inside this module a path is a
 * string with one character per byte (`latin1`), which maps every byte to itself and
 * back, so that a name which is not UTF-8 (a raw 0xFF, a lone byte where a sequence was
 * expected) is never confused with another name on its way to `check-ignore`, to
 * `realpath` or through a directory listing. ASCII names read as themselves.
 */
const toBytes = (path: string): Buffer => Buffer.from(path, "latin1");
const fromBytes = (bytes: Buffer): string => bytes.toString("latin1");
/** A path for a message: its bytes read as UTF-8, as a person sees them. */
export const forDisplay = (path: string): string => toBytes(path).toString("utf8");
/** NUL-delimited records of a git answer, as bytes, without the closing empty one. */
function records(bytes: Buffer): Buffer[] {
  const out: Buffer[] = [];
  let start = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] === 0) {
      out.push(bytes.subarray(start, i));
      start = i + 1;
    }
  }
  return out;
}
const BIG = 512 * 1024 * 1024;

/**
 * The physical path of a file, resolved as the operating system resolves it (every
 * symbolic link followed, then `..` of the target's directory), and kept as bytes: the
 * answer of the C library is a UTF-8 string, in which two paths that differ in a byte
 * that is not UTF-8 read the same. Here a path is the one-byte-per-character string
 * this module uses, so two different paths never compare equal.
 */
async function physicalPath(path: string): Promise<string> {
  if (!isAbsolute(path)) throw new Error(`not an absolute path: ${forDisplay(path)}`);
  const parts = path.split("/").filter((part) => part.length > 0);
  const resolved: string[] = [];
  let links = 0;
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (part === ".") continue;
    if (part === "..") {
      resolved.pop();
      continue;
    }
    resolved.push(part);
    const candidate = `/${resolved.join("/")}`;
    const entry = await lstat(toBytes(candidate));
    if (!entry.isSymbolicLink()) continue;
    links += 1;
    if (links > 40) throw new Error(`too many symbolic links: ${forDisplay(path)}`);
    const target = fromBytes(await readlink(toBytes(candidate), { encoding: "buffer" }));
    resolved.pop();
    if (isAbsolute(target)) resolved.length = 0;
    const rest = parts.slice(i + 1);
    parts.splice(0, parts.length, ...target.split("/").filter((p) => p.length > 0), ...rest);
    i = -1;
  }
  return `/${resolved.join("/")}`;
}

/**
 * Files of the worktree that are not part of the committed tree: changed, added and
 * untracked files, and ignored files other than what the runner installs and what a
 * build regenerates. Read as NUL-delimited records of bytes, so that a path is a path
 * whatever it contains (a file named `notes -> dist/x` is not build output under
 * `dist/`, and a name holding a byte that is not UTF-8 is asked about as that byte).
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
    { cwd: worktreePath, encoding: "buffer", maxBuffer: BIG },
  );
  const files: string[] = [];
  const list = records(stdout);
  for (let i = 0; i < list.length; i += 1) {
    const record = list[i];
    if (record.length < 4) continue;
    const status = record.subarray(0, 2).toString("latin1");
    const path = record.subarray(3);
    // A rename or copy record carries the previous path in the record that follows.
    if (status.includes("R") || status.includes("C")) i += 1;
    // Build output is regenerable when a `.gitignore` of the repository ignores it; a
    // file under `dist/` that git tracks or reports as new is work like any other, and
    // so is one that only the user's or the system's ignore file hides. The path is
    // asked about as git spelled it, in bytes.
    if (
      status === "!!" &&
      REGENERABLE_IGNORED.some((prefix) => fromBytes(path).startsWith(prefix)) &&
      (await ignoredByRepositoryRule(worktreePath, path))
    ) {
      continue;
    }
    files.push(fromBytes(path));
  }
  // A tree where git ignores letter case: an untracked `REPORT.md` beside a tracked
  // `report.md` is nothing to git (on a case-sensitive disk it is another file), so
  // the filesystem is asked as well.
  const shown = new Set(files);
  if ((await gitIgnoresCase(worktreePath)) === true) {
    for (const path of await filesGitDidNotList(worktreePath)) {
      if (!shown.has(path)) files.push(path);
    }
  }
  return files;
}

async function gitIgnoresCase(worktreePath: string): Promise<boolean | null> {
  try {
    const { stdout } = await execFileAsync(
      "git",
      [...NO_HOOKS, "config", "--type=bool", "--get", "core.ignoreCase"],
      { cwd: worktreePath },
    );
    return stdout.trim() === "true";
  } catch {
    return null;
  }
}

/**
 * Files on the disk of the worktree that git named nowhere (neither as tracked, nor
 * as new, nor as ignored), each asked about as git spells it when it is asked at all:
 * a file git does not know and does not ignore is work under another name. A
 * traversal that cannot finish throws (the caller keeps the tree).
 */
async function filesGitDidNotList(worktreePath: string): Promise<string[]> {
  const { stdout: named } = await execFileAsync(
    "git",
    [...NO_HOOKS, "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: worktreePath, encoding: "buffer", maxBuffer: BIG },
  );
  const known = new Set(records(named).map(fromBytes));
  const root = Buffer.from(worktreePath);
  const SLASH = Buffer.from("/");
  const DOT_GIT = Buffer.from(".git");
  const found: string[] = [];
  let seen = 0;
  const walk = async (relative: Buffer | null): Promise<void> => {
    const dir = relative === null ? root : Buffer.concat([root, SLASH, relative]);
    const entries = await readdir(dir, { withFileTypes: true, encoding: "buffer" });
    for (const entry of entries) {
      const name = entry.name as Buffer;
      seen += 1;
      if (seen > EMBEDDED_SCAN_LIMIT) throw new Error("too many entries to inspect");
      if (relative === null && name.equals(DOT_GIT)) continue;
      const path = relative === null ? name : Buffer.concat([relative, SLASH, name]);
      if (entry.isDirectory()) {
        await walk(path);
        continue;
      }
      if (!entry.isFile() && !entry.isSymbolicLink()) continue;
      const spelled = fromBytes(path);
      if (known.has(spelled) || found.includes(spelled)) continue;
      // Ignored by git at all? Then by a rule of the repository, and under a prefix a
      // build regenerates? Everything else is work.
      if (
        REGENERABLE_IGNORED.some((prefix) => spelled.startsWith(prefix)) &&
        (await ignoredByRepositoryRule(worktreePath, path))
      ) {
        continue;
      }
      found.push(spelled);
    }
  };
  await walk(null);
  return found;
}

const EMBEDDED_SCAN_LIMIT = 200_000;

/**
 * Directories under the worktree that hold a repository of their own: a `.git` entry
 * (directory or file), or a gitlink the index records (mode 160000: its id names a
 * commit of a repository whose object store is not this one). The outer repository's
 * own metadata is not one. A `node_modules` directory is skipped only when a
 * `.gitignore` of the checkout ignores it (the dependencies the build reinstalls); by
 * its name alone it proves nothing. A traversal that cannot finish throws: what was
 * not inspected is not empty.
 */
export async function embeddedRepositories(worktreePath: string): Promise<string[]> {
  const root = Buffer.from(worktreePath);
  const SLASH = Buffer.from("/");
  const DOT_GIT = Buffer.from(".git");
  const NODE_MODULES = Buffer.from("node_modules");
  const found: string[] = [];
  let seen = 0;
  const walk = async (relative: Buffer | null): Promise<void> => {
    if (found.length >= 50) return;
    const dir = relative === null ? root : Buffer.concat([root, SLASH, relative]);
    // Names as the filesystem holds them: two directories whose names differ in one
    // byte are two directories, not one visited twice.
    const entries = await readdir(dir, { withFileTypes: true, encoding: "buffer" });
    for (const entry of entries) {
      const name = entry.name as Buffer;
      seen += 1;
      if (seen > EMBEDDED_SCAN_LIMIT) throw new Error("too many entries to inspect");
      if (relative === null && name.equals(DOT_GIT)) continue;
      if (name.equals(DOT_GIT)) {
        found.push(relative === null ? "." : fromBytes(relative));
        continue;
      }
      if (!entry.isDirectory()) continue;
      const path = relative === null ? name : Buffer.concat([relative, SLASH, name]);
      if (name.equals(NODE_MODULES)) {
        if (await ignoredByRepositoryRule(worktreePath, Buffer.concat([path, SLASH]))) continue;
      }
      await walk(path);
    }
  };
  await walk(null);
  const { stdout } = await execFileAsync("git", ["ls-files", "--stage", "-z"], {
    cwd: worktreePath,
    encoding: "buffer",
    maxBuffer: BIG,
  });
  for (const record of records(stdout)) {
    if (!record.subarray(0, 7).equals(Buffer.from("160000 "))) continue;
    const tab = record.indexOf(9);
    if (tab < 0) continue;
    const path = record.subarray(tab + 1);
    const spelled = fromBytes(path);
    if (path.length > 0 && !found.includes(spelled)) found.push(spelled);
  }
  return found;
}

/**
 * Whether a `.gitignore` inside the worktree is what ignores a path: the source
 * `git check-ignore -v` names must resolve to a `.gitignore` of the checkout, never a
 * file outside it (the user's or the system's exclude file, whatever its name: a
 * user-wide file called `.gitignore` hides nothing the runner may delete). Anything
 * else, and any doubt: no.
 */
async function ignoredByRepositoryRule(worktreePath: string, path: Buffer): Promise<boolean> {
  try {
    // The verbose protocol, NUL-delimited (git reads the paths from stdin): source,
    // line, pattern, path, each complete (a source whose name holds a colon is one
    // field here, not three). The path goes in and is compared as bytes.
    const asked = execFileAsync("git", [...NO_HOOKS, "check-ignore", "-v", "-z", "--stdin"], {
      cwd: worktreePath,
      encoding: "buffer",
      maxBuffer: BIG,
    });
    asked.child.stdin?.end(Buffer.concat([path, Buffer.from([0])]));
    const { stdout } = await asked;
    const fields = records(stdout);
    if (fields.length < 4 || !fields[3].equals(path) || fields[0].length === 0) return false;
    const source = fields[0];
    // The physical location decides, whatever the spelling (`..` segments, symlinks,
    // a relative or absolute path): the rule must live inside the checkout. The source
    // is handed to the filesystem as git spelled it, without resolving `..` first, so
    // that `settings-dir/../.gitignore` follows the symlink before going up.
    const absolute = isAbsolute(fromBytes(source));
    const [realSource, realRoot] = await Promise.all([
      physicalPath(absolute ? fromBytes(source) : `${worktreePath}${sep}${fromBytes(source)}`),
      physicalPath(worktreePath),
    ]);
    return realSource.startsWith(`${realRoot}/`) && /(^|\/)\.gitignore$/.test(realSource);
  } catch {
    return false;
  }
}

/** Prefix of the refs that keep commits only a worktree's history remembered. */
export const RECOVERY_REF_PREFIX = "refs/mdt-recovery/";

/**
 * The commits the worktree's HEAD ever pointed at that the given tip does not contain:
 * a commit made and reverted, a detached commit, a branch tip seen from the checkout.
 * The worktree's own reflog is the only record of such history, and it goes with the
 * worktree. No reflog at all (logging disabled) proves nothing: the answer is "cannot
 * tell", and the caller keeps the worktree.
 */
async function historyBeyond(
  worktreePath: string,
  tipSha: string,
  branch?: string | null,
): Promise<{ commits: string[]; uncertain: boolean }> {
  let log: string;
  try {
    ({ stdout: log } = await execFileAsync("git", ["reflog", "show", "--format=%H", "HEAD"], {
      cwd: worktreePath,
    }));
  } catch {
    return { commits: [], uncertain: true };
  }
  const commits = [...new Set(log.split("\n").filter(Boolean))];
  if (commits.length === 0) return { commits: [], uncertain: true };
  if (branch) {
    // The assigned branch goes with the worktree too, and its own reflog may name
    // commits the checkout never showed (a branch moved with `update-ref` or `commit-tree`).
    const exists = await execFileAsync(
      "git",
      [...NO_HOOKS, "rev-parse", "--verify", "-q", `refs/heads/${branch}`],
      { cwd: worktreePath },
    )
      .then(() => true)
      .catch(() => false);
    if (exists) {
      try {
        const { stdout: branchLog } = await execFileAsync(
          "git",
          ["reflog", "show", "--format=%H", `refs/heads/${branch}`],
          { cwd: worktreePath },
        );
        for (const line of branchLog.split("\n").filter(Boolean)) {
          if (!commits.includes(line)) commits.push(line);
        }
      } catch {
        return { commits: [], uncertain: true };
      }
    }
  }
  const beyond: string[] = [];
  for (const commit of commits) {
    if (commit === tipSha) continue;
    const contained = await execFileAsync(
      "git",
      [...NO_HOOKS, "merge-base", "--is-ancestor", commit, tipSha],
      { cwd: worktreePath },
    )
      .then(() => true)
      .catch(() => false);
    if (!contained) beyond.push(commit);
  }
  return { commits: beyond, uncertain: false };
}

/**
 * Gives every commit only the worktree's history remembers a ref in the repository,
 * `refs/mdt-recovery/<run id>/<n>`, so that removing the worktree loses nothing: the
 * commits stay reachable by name until a person deletes the refs. Must run while the
 * worktree still exists. Returns the refs; throws when the history cannot be read.
 */
export async function preserveHistory(
  repoRoot: string,
  worktreePath: string,
  runId: string,
  tipSha: string,
  branch?: string | null,
): Promise<string[]> {
  const history = await historyBeyond(worktreePath, tipSha, branch);
  if (history.uncertain) throw new Error(`the history of ${worktreePath} cannot be read`);
  const safe = runId.replace(/[^A-Za-z0-9._-]+/g, "-");
  const refs: string[] = [];
  for (const [index, commit] of history.commits.entries()) {
    const ref = `${RECOVERY_REF_PREFIX}${safe}/${index + 1}`;
    await execFileAsync("git", ["update-ref", ref, commit], { cwd: repoRoot });
    refs.push(ref);
  }
  return refs;
}

/**
 * Commits on no branch: commits at `HEAD` (or anywhere the checkout moved) that the
 * assigned branch does not contain, and would be lost with the worktree.
 */
export async function commitsOutsideTheTree(
  worktreePath: string,
  branch: string,
): Promise<number | null> {
  const branchRef = `refs/heads/${branch}`;
  const exists = await execFileAsync(
    "git",
    [...NO_HOOKS, "rev-parse", "--verify", "-q", branchRef],
    { cwd: worktreePath },
  )
    .then(() => true)
    .catch(() => false);
  if (!exists) {
    // No such branch: everything at HEAD beyond the base is on no branch, but the base
    // is the caller's to judge; here nothing is known to be outside the tree.
    return 0;
  }
  try {
    const { stdout } = await execFileAsync(
      "git",
      [...NO_HOOKS, "rev-list", "--count", `${branchRef}..HEAD`],
      { cwd: worktreePath, maxBuffer: 512 * 1024 * 1024 },
    );
    return Number(stdout.trim()) || 0;
  } catch {
    return null;
  }
}

/**
 * Entries git was told not to look at (`assume-unchanged`, `skip-worktree`): their
 * edits never appear in `git status`, so a clean status proves nothing about them.
 */
async function hiddenEntries(worktreePath: string): Promise<number> {
  // Large enough for an index of hundreds of thousands of paths; a listing that does
  // not fit is a read failure, and the caller keeps the tree.
  const { stdout } = await execFileAsync("git", [...NO_HOOKS, "ls-files", "-v"], {
    cwd: worktreePath,
    maxBuffer: 512 * 1024 * 1024,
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
  // A worktree whose state cannot be read holds work as far as cleanup is concerned.
  return leftovers(worktreePath, baseSha, branch).catch(() => "its state cannot be read");
}

/**
 * What the given tip (the starting commit, or the published one) left behind, or null
 * when the worktree holds nothing besides it: files outside the tree (changed,
 * untracked, or hidden from git by an index flag), commits on the assigned branch
 * beyond it, commits on no branch. Judged after publication too: a candidate that was
 * published says nothing about files git never showed.
 */
export async function leftovers(
  worktreePath: string,
  tipSha: string,
  branch?: string | null,
): Promise<string | null> {
  const files = await filesOutsideTheTree(worktreePath).catch(() => null);
  const parts: string[] = [];
  if (files === null) parts.push("files git could not list");
  else if (files.length > 0) parts.push(`${files.length} file(s)`);
  // A listing that cannot be read proves nothing: the tree is kept as if it held such
  // files (a failed inspection is never a clean one).
  const hidden = await hiddenEntries(worktreePath).catch(() => null);
  if (hidden === null) parts.push("files git's index listing did not show");
  else if (hidden > 0) parts.push(`${hidden} file(s) git was told not to look at`);
  // An embedded repository keeps its commits in its own object store; the outer tree
  // records only its head's id, so the commits go with the worktree.
  const embedded = await embeddedRepositories(worktreePath).catch(() => null);
  if (embedded === null) parts.push("embedded repositories that could not be listed");
  else if (embedded.length > 0) {
    parts.push(
      `${embedded.length} embedded repositor${embedded.length === 1 ? "y" : "ies"} whose commits the outer repository does not hold (e.g. ${forDisplay(embedded[0])})`,
    );
  }
  // A merge, rebase, cherry-pick or revert that never finished can hold the agent's
  // work in its own state (an autostash, a conflict resolution), whatever the files
  // show: `git merge --abort` gives it back.
  const operation = await operationInProgress(worktreePath).catch(
    () => "a git operation may be in progress",
  );
  if (operation !== null) parts.push(operation);
  const beyond = async (range: string): Promise<{ count: number; read: boolean }> => {
    try {
      const { stdout } = await execFileAsync("git", [...NO_HOOKS, "rev-list", "--count", range], {
        cwd: worktreePath,
      });
      return { count: Number(stdout.trim()) || 0, read: true };
    } catch {
      return { count: 0, read: false };
    }
  };
  if (branch) {
    const onBranch = await beyond(`${tipSha}..refs/heads/${branch}`);
    if (!onBranch.read) {
      // The branch may not exist any more; or it may and the count failed. Either way,
      // the worktree's own state says nothing about it: keep the tree when the branch
      // exists, since its commits beyond the tip would go with it.
      const exists = await execFileAsync(
        "git",
        [...NO_HOOKS, "rev-parse", "--verify", "-q", `refs/heads/${branch}`],
        { cwd: worktreePath },
      )
        .then(() => true)
        .catch(() => false);
      if (exists) parts.push("commits on the assigned branch that could not be counted");
    } else if (onBranch.count > 0) {
      parts.push(`${onBranch.count} commit(s) on the assigned branch beyond it`);
    }
    const loose = await commitsOutsideTheTree(worktreePath, branch);
    if (loose === null) parts.push("commits on no branch that could not be counted");
    else if (loose > 0) parts.push(`${loose} commit(s) on no branch`);
  }
  return parts.length > 0 ? `it has ${parts.join(", ")}` : null;
}

/**
 * When the index holds a version of a file that is neither the committed one nor the
 * one on disk, the index is written as a commit under `refs/mdt-recovery/<run>/index`
 * (parent: HEAD), before anything restages. Without a recovery context, a distinct
 * staged version is left in place by refusing to stage at all (the caller keeps the
 * tree). Returns the ref written, or null.
 */
const OPERATIONS: [string, string][] = [
  ["MERGE_HEAD", "a merge is in progress"],
  ["REBASE_HEAD", "a rebase is in progress"],
  ["rebase-merge", "a rebase is in progress"],
  ["rebase-apply", "a rebase is in progress"],
  ["CHERRY_PICK_HEAD", "a cherry-pick is in progress"],
  ["REVERT_HEAD", "a revert is in progress"],
  ["BISECT_LOG", "a bisect is in progress"],
];

/** The unfinished git operation of the worktree, by its state file, or null. */
async function operationInProgress(worktreePath: string): Promise<string | null> {
  for (const [marker, description] of OPERATIONS) {
    const { stdout } = await execFileAsync(
      "git",
      [...NO_HOOKS, "rev-parse", "--git-path", marker],
      { cwd: worktreePath },
    );
    if (existsSync(stdout.trim())) {
      return `${description} (${marker} present; its state may hold work)`;
    }
  }
  return null;
}

async function preserveStagedDraft(
  git: (args: string[]) => Promise<{ stdout: string }>,
  worktree: string,
  recovery?: { repoRoot: string; runId: string },
): Promise<string | null> {
  // Two lists of names as git holds them, NUL-delimited and compared byte for byte: the
  // paths the index stages (HEAD → index) and the paths whose file differs from the
  // index (index → worktree). A path in both holds a staged version that is the only
  // named copy of itself. No name is handed back to git as a pathspec, so a name with a
  // colon, a tab, a non-ASCII letter or a byte that is not UTF-8 is compared exactly.
  // The decision does not depend on names: `diff --quiet` answers whether the index
  // differs from HEAD and whether the files on disk differ from the index (exit 1), and
  // any other outcome is doubt. When both differ, restaging would overwrite a staged
  // version, whatever git calls the change afterwards (a rename with edits is one path
  // in the index and another one on disk).
  const differs = async (args: string[]): Promise<boolean> => {
    try {
      await execFileAsync("git", [...NO_HOOKS, ...args, "--quiet"], { cwd: worktree });
      return false;
    } catch (error) {
      if ((error as { code?: number }).code === 1) return true;
      throw error;
    }
  };
  const names = async (args: string[]): Promise<string[]> => {
    const { stdout } = await execFileAsync("git", [...NO_HOOKS, ...args], {
      cwd: worktree,
      encoding: "buffer",
      maxBuffer: BIG,
    });
    return records(stdout).map(fromBytes);
  };
  let staged: string[] = [];
  let changed: string[] = [];
  let indexChanged = false;
  let worktreeChanged = false;
  let uncertain = false;
  try {
    [indexChanged, worktreeChanged] = await Promise.all([
      differs(["diff", "--cached"]),
      differs(["diff"]),
    ]);
    if (indexChanged && worktreeChanged) {
      [staged, changed] = await Promise.all([
        names(["diff", "--cached", "--name-only", "-z", "--no-renames"]),
        names(["diff", "--name-only", "-z", "--no-renames"]),
      ]);
    }
  } catch {
    uncertain = true;
  }
  if (!(indexChanged && worktreeChanged) && !uncertain) return null;
  const changedSet = new Set(changed);
  const distinct = staged.filter((path) => changedSet.has(path));
  if (!recovery) {
    throw new Error(
      `the index holds staged versions that differ from the files on disk (${distinct.slice(0, 5).map(forDisplay).join(", ")}${uncertain ? "; some could not be compared" : ""}); nothing was restaged`,
    );
  }
  const { stdout: tree } = await git(["write-tree"]);
  const { stdout: head } = await git(["rev-parse", "HEAD"]);
  const { stdout: commit } = await git([
    `-c`,
    `user.name=${AGENT_AUTHOR.name}`,
    `-c`,
    `user.email=${AGENT_AUTHOR.email}`,
    "commit-tree",
    tree.trim(),
    "-p",
    head.trim(),
    "-m",
    "staged draft of the agent, before the candidate was assembled",
  ]);
  const safe = recovery.runId.replace(/[^A-Za-z0-9._-]+/g, "-");
  const ref = `${RECOVERY_REF_PREFIX}${safe}/index`;
  await execFileAsync("git", ["update-ref", ref, commit.trim()], { cwd: recovery.repoRoot });
  return ref;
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
  /** Ref that keeps a distinct staged version of a file, when there was one. */
  stagedDraftRef: string | null;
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
  recovery?: { repoRoot: string; runId: string },
): Promise<CommitOutcome> {
  const git = (args: string[]) =>
    execFileAsync("git", [...NO_HOOKS, ...args], {
      cwd: worktreePath,
      maxBuffer: 512 * 1024 * 1024,
    });
  // A staged version that differs from the file on disk is a draft of its own (the agent
  // staged, then kept editing, or restored the file). Restaging everything would
  // overwrite the only named copy of it, so it is kept under a ref first.
  const stagedDraftRef = await preserveStagedDraft(git, worktreePath, recovery);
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
  if (changed.length === 0) return { committed: false, headSha, changedFiles: 0, stagedDraftRef };
  return { committed: true, headSha, changedFiles: changed.length, stagedDraftRef };
}
