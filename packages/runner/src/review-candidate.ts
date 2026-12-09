import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { type RunEvent, runClaudeHeadless } from "@mydevtodos/adapters-claude";
import type { RunCandidate } from "@mydevtodos/core";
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
import { createDetachedWorktree, removeDetachedWorktree } from "./workspace.js";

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
  base: string | null;
  mergeBase: string | null;
  stat: string;
  diff: string | null;
};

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

  const base = candidate.base ?? null;
  let mergeBase: string | null = null;
  if (base) {
    await git(repoRoot, ["fetch", "--quiet", "origin", base], token).catch(() => undefined);
    mergeBase = await git(repoRoot, ["merge-base", candidate.headSha, `origin/${base}`], token)
      .then((out) => out.trim() || null)
      .catch(() => null);
  }
  const stat = mergeBase
    ? await git(repoRoot, ["diff", "--stat", mergeBase, candidate.headSha], token)
    : "";
  let diff: string | null = mergeBase
    ? await git(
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
      )
    : "";
  if (diff !== null && diff.length > DIFF_LIMIT_CHARS) diff = null;

  const checkout = await createDetachedWorktree(repoRoot, candidate.headSha, { readOnly: true });
  try {
    const configRoot = `${checkout.parent}/config`;
    await writePreparedClaudeConfig(configRoot);
    await overlayPreparedConfig(checkout.path, configRoot);
    await execFileAsync("chmod", ["-R", "a-w", checkout.path]);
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
      baseLabel: checkout.base ?? "main",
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
        env: { CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR ?? configRoot },
      },
      (event: RunEvent) => options.events.push({ eventType: event.type, payload: event }),
    );
    const finalText = reviewerText(result.events);
    const parsed = parseVerdict(finalText);
    options.events.push({
      eventType: "review.verdict_parsed",
      payload: { verdict: parsed, headSha: candidate.headSha },
    });
    if (parsed === null) {
      options.events.push({
        eventType: "error",
        payload: {
          message:
            "Reviewer reply has no VERDICT line. The gate stays closed until a reviewer submits a verdict.",
        },
      });
      return {
        status: "failed",
        sessionId: result.sessionId,
        totalCostUsd: result.chargedCostUsd,
      };
    }
    return {
      status: result.status,
      sessionId: result.sessionId,
      totalCostUsd: result.chargedCostUsd,
      verdict: {
        verdict: parsed,
        commitSha: candidate.headSha,
        details: finalText.slice(0, VERDICT_DETAILS_LIMIT),
      },
    };
  } finally {
    await removeDetachedWorktree(checkout.path, checkout.parent, repoRoot);
  }
}

function reviewerText(events: RunEvent[]): string {
  const result = events.filter((event) => event.type === "result").pop();
  if (result && result.type === "result" && result.text.trim()) return result.text;
  return events
    .filter((event) => event.type === "message" && event.role === "assistant")
    .map((event) => (event.type === "message" ? event.text : ""))
    .join("\n");
}
