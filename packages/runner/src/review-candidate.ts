import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { type RunEvent, runClaudeHeadless } from "@mydevtodos/adapters-claude";
import type { RunCandidate } from "@mydevtodos/core";
import { buildAgentEnv } from "./agent-env.js";
import { anonymousGitEnv, gitAuthEnv, NO_CREDENTIAL_ARGS } from "./github-publish.js";
import { overlayPreparedConfig } from "./overlay-config.js";
import { writePreparedClaudeConfig } from "./prepared-settings.js";
import {
  buildReviewPrompt,
  DIFF_LIMIT_CHARS,
  parseVerdict,
  REVIEWER_INSTRUCTIONS,
  VERDICT_DETAILS_LIMIT,
} from "./review-prompt.js";
import { REVIEWER_DISALLOWED_TOOLS } from "./reviewer-profile.js";
import { createDetachedWorktree, lockWorktree, removeDetachedWorktree } from "./workspace.js";

const execFileAsync = promisify(execFile);

async function git(repoRoot: string, args: string[], token: string | null): Promise<string> {
  // Without a token the command carries no credential at all: it reads what an
  // anonymous reader of the repository reads, or nothing.
  const { stdout } = await execFileAsync("git", token ? args : [...NO_CREDENTIAL_ARGS, ...args], {
    cwd: repoRoot,
    env: token ? gitAuthEnv(token) : anonymousGitEnv(),
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
}

/**
 * The candidate is read from the repository the control plane serves, over HTTPS, or
 * from a repository on this machine. A remote reached through SSH, or on another
 * host, would answer to the runner user's own credentials: the review is refused.
 * The answer is the address the review fetches from.
 */
async function readableOrigin(repoRoot: string, token: string | null): Promise<string> {
  // The configured address, not the one `remote get-url` reports after the
  // checkout's own URL rewrites: the review judges the address it will fetch from.
  const address = (
    await git(repoRoot, ["config", "--get", "remote.origin.url"], token).catch(() => "")
  ).trim();
  const origin = address.replace(/\/+$/, "").replace(/\.git$/, "");
  const host = process.env.GITHUB_HOST ?? "github.com";
  const owner = process.env.GITHUB_OWNER?.trim();
  const repo = process.env.GITHUB_REPO?.trim();
  const served = owner && repo ? `https://${host}/${owner}/${repo}` : null;
  const looksLocal = (value: string) =>
    value.length > 0 &&
    (/^file:\/\//.test(value) || !/^[A-Za-z][A-Za-z0-9+.-]*:/.test(value)) &&
    !/^[^/\\@]+@[^/\\]+:/.test(value);
  const exists = (value: string) => existsSync(value.replace(/^file:\/\//, ""));
  // A local repository counts as such by its address as configured: a directory whose
  // name ends in `.git` is a repository, not a suffix to strip, and it is fetched
  // from as configured.
  const local = looksLocal(address) && exists(address);
  if (served && origin === served) return origin;
  if (local) return address;
  throw new CandidateUnavailableError(
    `origin is ${origin || "not set"}; the review reads the served repository over HTTPS (${
      served ?? "GITHUB_OWNER and GITHUB_REPO are not set on this runner"
    }) or a repository on this machine, never a remote that answers to this user's own credentials. No review.`,
  );
}

export type CandidateCheckout = {
  path: string;
  parent: string;
  /** The bare repository the candidate was fetched into: empty configuration of its own. */
  repository: string;
  /** The temporary directory that holds `repository`; removed with the checkout. */
  transport: string;
  base: string;
  mergeBase: string;
  stat: string;
  diff: string | null;
};

/** The candidate cannot be reviewed as it was handed out; the run fails without a verdict. */
export class CandidateUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CandidateUnavailableError";
  }
}

function refspec(ref: string): string {
  // Branch names and pull request refs both land under refs/remotes/origin, so the
  // base can be named the same way whatever was fetched before it.
  return ref.startsWith("pull/")
    ? `+refs/${ref}:refs/remotes/origin/${ref}`
    : `+refs/heads/${ref}:refs/remotes/origin/${ref}`;
}

/**
 * A bare repository of the review's own, in a temporary directory, created with no
 * configuration: nothing of the deploy checkout's git configuration (local headers,
 * URL rewrites, included files) and nothing of the user's takes part in the fetch.
 */
async function transportRepository(token: string | null): Promise<{ dir: string; bare: string }> {
  const dir = await mkdtemp(join(tmpdir(), "mdt-review-"));
  const bare = join(dir, "candidate.git");
  await git(dir, ["init", "--quiet", "--bare", bare], token);
  return { dir, bare };
}

/**
 * Fetches the candidate commit into a repository of the review's own, checks it out
 * read-only and collects the diff against the base branch. The reviewer never looks
 * at the deploy checkout's working tree, and no transport reads its configuration.
 */
export async function prepareCandidate(
  repoRoot: string,
  candidate: RunCandidate,
  token: string | null,
): Promise<CandidateCheckout> {
  const origin = await readableOrigin(repoRoot, token);
  const { dir, bare } = await transportRepository(token);
  try {
    const refs = [
      ...(candidate.branch ? [candidate.branch] : []),
      ...(candidate.pullRequestNumber ? [`pull/${candidate.pullRequestNumber}/head`] : []),
    ];
    for (const ref of refs) {
      await git(bare, ["fetch", "--quiet", origin, refspec(ref)], token).catch(() => undefined);
    }
    await git(bare, ["cat-file", "-e", `${candidate.headSha}^{commit}`], token);

    const base = candidate.base;
    // Without a base branch and a merge base there is no diff to judge, so the review
    // would be a reading of the issue text. That is not evidence: fail closed.
    if (!base) {
      throw new CandidateUnavailableError(
        `Candidate ${candidate.headSha} has no base branch; the diff cannot be built and the review is refused.`,
      );
    }
    await git(bare, ["fetch", "--quiet", origin, refspec(base)], token);
    let mergeBase: string;
    try {
      mergeBase = (
        await git(bare, ["merge-base", candidate.headSha, `refs/remotes/origin/${base}`], token)
      ).trim();
    } catch {
      throw new CandidateUnavailableError(
        `No merge base found for ${candidate.headSha} and origin/${base}; the diff cannot be built and the review is refused.`,
      );
    }
    if (!mergeBase) {
      throw new CandidateUnavailableError(
        `No merge base found for ${candidate.headSha} and origin/${base}.`,
      );
    }
    const stat = await git(bare, ["diff", "--stat", mergeBase, candidate.headSha], token);
    let diff: string | null = await git(
      bare,
      [
        "diff",
        "--no-color",
        mergeBase,
        candidate.headSha,
        "--",
        ".",
        ":(exclude)package-lock.json",
        ":(exclude)*.lock",
      ],
      token,
    );
    if (diff.length > DIFF_LIMIT_CHARS) diff = null;

    // The prepared configuration is installed first, then the tree is made read-only:
    // a locked tree cannot receive the overlay, and a non-root runner could not start.
    const checkout = await createDetachedWorktree(bare, candidate.headSha);
    try {
      const configRoot = `${checkout.parent}/config`;
      await writePreparedClaudeConfig(configRoot);
      await overlayPreparedConfig(checkout.path, configRoot);
      await lockWorktree(checkout.path);
    } catch (error) {
      await removeDetachedWorktree(checkout.path, checkout.parent, bare);
      throw error;
    }
    return { ...checkout, repository: bare, transport: dir, base, mergeBase, stat, diff };
  } catch (error) {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

/** Turns a CLI session over the candidate into a verdict bound to its commit. */
export async function reviewCandidate(options: {
  repoRoot: string;
  assignment: { runId: string; hostId: string; title: string; body: string };
  candidate: RunCandidate;
  installationToken: string | null;
  maxTurns: number;
  env?: NodeJS.ProcessEnv;
  events: { eventType: string; payload: unknown }[];
}): Promise<{
  status: "succeeded" | "failed";
  sessionId: string | null;
  totalCostUsd: number;
  verdict?: { verdict: "pass" | "fail"; commitSha: string; details: string };
}> {
  const { repoRoot, assignment, candidate, installationToken } = options;
  const checkout = await prepareCandidate(repoRoot, candidate, installationToken);
  options.events.push({
    eventType: "candidate.checked_out",
    payload: {
      headSha: candidate.headSha,
      base: checkout.base,
      mergeBase: checkout.mergeBase,
      pullRequestNumber: candidate.pullRequestNumber,
      stat: checkout.stat.slice(0, 2000),
      diffIncluded: checkout.diff !== null,
    },
  });
  try {
    const prompt = buildReviewPrompt({
      issueNumber: assignment.hostId,
      title: assignment.title,
      body: assignment.body,
      candidate,
      baseLabel: checkout.base,
      mergeBase: checkout.mergeBase,
      stat: checkout.stat,
      diff: checkout.diff,
    });
    const configRoot = `${checkout.parent}/config`;
    const settingsPath = `${configRoot}/.claude/settings.json`;
    const result = await runClaudeHeadless(
      {
        cwd: checkout.path,
        prompt,
        instructions: REVIEWER_INSTRUCTIONS,
        settingsPath,
        maxTurns: options.maxTurns,
        disallowedTools: [...REVIEWER_DISALLOWED_TOOLS],
        // Only what the reviewer needs: model credentials and its own configuration
        // directory. Nothing of the runner's environment, in particular no App key.
        env: buildAgentEnv(options.env ?? process.env, {
          CLAUDE_CONFIG_DIR: configRoot,
          CI: "1",
        }) as Record<string, string>,
      },
      (event: RunEvent) => options.events.push({ eventType: event.type, payload: event }),
    );
    if (result.error) {
      options.events.push({
        eventType: "error",
        payload: { message: result.error, reason: "agent_process_not_started" },
      });
    }
    // A verdict is read from the final result of a session that ended well. Text from
    // an interrupted or failed session, or from intermediate messages, is not a verdict.
    const finalText = result.status === "succeeded" ? reviewerText(result.events) : null;
    const parsed = finalText === null ? null : parseVerdict(finalText);
    options.events.push({
      eventType: "review.verdict_parsed",
      payload: {
        verdict: parsed,
        headSha: candidate.headSha,
        sessionStatus: result.status,
        finalResultSeen: finalText !== null,
      },
    });
    if (parsed === null) {
      options.events.push({
        eventType: "error",
        payload: {
          message:
            result.status === "succeeded"
              ? "Reviewer reply does not end with a single VERDICT line. The gate stays closed until a reviewer submits a verdict."
              : "Reviewer session did not finish. The gate stays closed until a reviewer submits a verdict.",
        },
      });
      return {
        status: "failed",
        sessionId: result.sessionId,
        totalCostUsd: result.chargedCostUsd,
      };
    }
    return {
      status: "succeeded",
      sessionId: result.sessionId,
      totalCostUsd: result.chargedCostUsd,
      verdict: {
        verdict: parsed,
        commitSha: candidate.headSha,
        details: finalText?.slice(0, VERDICT_DETAILS_LIMIT) ?? "",
      },
    };
  } finally {
    await removeDetachedWorktree(checkout.path, checkout.parent, checkout.repository);
    await rm(checkout.transport, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** The text of the session's final result, when the session produced one. */
function reviewerText(events: RunEvent[]): string | null {
  const result = events.filter((event) => event.type === "result").pop();
  if (result && result.type === "result" && result.text.trim()) return result.text;
  return null;
}
