import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { type RunEvent, runClaudeHeadless } from "@mydevtodos/adapters-claude";
import type { RunCandidate } from "@mydevtodos/core";
import { buildAgentEnv } from "./agent-env.js";
import { gitAuthEnv } from "./github-publish.js";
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
  const { stdout } = await execFileAsync("git", args, {
    cwd: repoRoot,
    env: gitAuthEnv(token),
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
}

export type CandidateCheckout = {
  path: string;
  parent: string;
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

/**
 * Fetches the candidate commit, checks it out read-only and collects the diff against
 * the base branch. The reviewer never looks at the deploy checkout's working tree.
 */
export async function prepareCandidate(
  repoRoot: string,
  candidate: RunCandidate,
  token: string | null,
): Promise<CandidateCheckout> {
  const refs = [
    ...(candidate.branch ? [candidate.branch] : []),
    ...(candidate.pullRequestNumber ? [`pull/${candidate.pullRequestNumber}/head`] : []),
  ];
  for (const ref of refs) {
    await git(repoRoot, ["fetch", "--quiet", "origin", ref], token).catch(() => undefined);
  }
  await git(repoRoot, ["cat-file", "-e", `${candidate.headSha}^{commit}`], token);

  const base = candidate.base;
  // Without a base branch and a merge base there is no diff to judge, so the review
  // would be a reading of the issue text. That is not evidence: fail closed.
  if (!base) {
    throw new CandidateUnavailableError(
      `Candidate ${candidate.headSha} has no base branch; the diff cannot be built and the review is refused.`,
    );
  }
  await git(repoRoot, ["fetch", "--quiet", "origin", base], token);
  let mergeBase: string;
  try {
    mergeBase = (
      await git(repoRoot, ["merge-base", candidate.headSha, `origin/${base}`], token)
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
  const stat = await git(repoRoot, ["diff", "--stat", mergeBase, candidate.headSha], token);
  let diff: string | null = await git(
    repoRoot,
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
  const checkout = await createDetachedWorktree(repoRoot, candidate.headSha);
  try {
    const configRoot = `${checkout.parent}/config`;
    await writePreparedClaudeConfig(configRoot);
    await overlayPreparedConfig(checkout.path, configRoot);
    await lockWorktree(checkout.path);
  } catch (error) {
    await removeDetachedWorktree(checkout.path, checkout.parent, repoRoot);
    throw error;
  }
  return { ...checkout, base, mergeBase, stat, diff };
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
    await removeDetachedWorktree(checkout.path, checkout.parent, repoRoot);
  }
}

/** The text of the session's final result, when the session produced one. */
function reviewerText(events: RunEvent[]): string | null {
  const result = events.filter((event) => event.type === "result").pop();
  if (result && result.type === "result" && result.text.trim()) return result.text;
  return null;
}
