import { type RunEvent, runClaudeHeadless } from "@mydevtodos/adapters-claude";
import { type RunAssignment, redactSecrets } from "@mydevtodos/core";
import { commitAgentChanges, hasUnpublishedChanges } from "./agent-commit.js";
import { pushBranchAndOpenDraftPr } from "./github-publish.js";
import { overlayPreparedConfig } from "./overlay-config.js";
import { writePreparedClaudeConfig } from "./prepared-settings.js";
import { reviewCandidate } from "./review-candidate.js";
import { createRunWorkspace, keepWorkspace, removeWorkspace } from "./workspace.js";

async function fetchInstallationToken(runnerToken: string): Promise<string | null> {
  const base = (process.env.MDT_CONTROL_PLANE_URL ?? "http://127.0.0.1:8080").replace(/\/$/, "");
  if (!runnerToken) return null;
  try {
    const response = await fetch(`${base}/api/v1/github/installation-token`, {
      method: "POST",
      headers: { authorization: `Bearer ${runnerToken}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { token: string };
    return body.token;
  } catch {
    return null;
  }
}

import { buildAgentEnv } from "./agent-env.js";

export { buildAgentEnv };

function maxTurnsFromEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export type ExecuteResult = {
  status: "succeeded" | "failed";
  /** Why a run failed when the agent session itself did not (publishing, candidate). */
  blockedReason?: string;
  sessionId: string | null;
  totalCostUsd: number | null;
  headSha: string | null;
  branch: string | null;
  workspacePath: string | null;
  events: { eventType: string; payload: unknown }[];
  pullRequest?: { url: string; number: number; headSha: string; branch: string; base: string };
  verdict?: { verdict: "pass" | "fail"; commitSha: string; details: string };
};

/** Reasons a run fails after its agent session, recorded on the run and in the event log. */
export type PublishBlockReason =
  | "publish_not_configured"
  | "no_candidate_changes"
  | "publish_failed";

class PublishError extends Error {
  constructor(
    readonly reason: PublishBlockReason,
    message: string,
  ) {
    super(message);
    this.name = "PublishError";
  }
}

export async function executeRun(
  assignment: RunAssignment,
  runnerToken: string,
): Promise<ExecuteResult> {
  const repoRoot = process.env.MDT_REPO_ROOT ?? process.cwd();
  const owner = process.env.GITHUB_OWNER;
  const repo = process.env.GITHUB_REPO;
  const events: { eventType: string; payload: unknown }[] = [];

  if (assignment.role === "reviewer") {
    const candidate = assignment.candidate;
    if (!candidate?.headSha) {
      events.push({
        eventType: "error",
        payload: { message: "Reviewer run handed out without a candidate commit." },
      });
      return {
        status: "failed",
        blockedReason: "no_candidate_commit",
        sessionId: null,
        totalCostUsd: null,
        headSha: null,
        branch: null,
        workspacePath: null,
        events,
      };
    }
    const token = await fetchInstallationToken(runnerToken);
    try {
      const result = await reviewCandidate({
        repoRoot,
        assignment,
        candidate,
        installationToken: token,
        maxTurns: maxTurnsFromEnv("MDT_REVIEWER_MAX_TURNS", 16),
        env: process.env,
        events,
      });
      return {
        status: result.status,
        sessionId: result.sessionId,
        totalCostUsd: result.totalCostUsd,
        headSha: candidate.headSha,
        branch: candidate.branch,
        workspacePath: null,
        events,
        verdict: result.verdict,
      };
    } catch (error) {
      // The candidate could not be checked out or compared: no review, no verdict.
      events.push({ eventType: "error", payload: { message: describe(error) } });
      return {
        status: "failed",
        blockedReason: "candidate_unavailable",
        sessionId: null,
        totalCostUsd: null,
        headSha: candidate.headSha,
        branch: candidate.branch,
        workspacePath: null,
        events,
      };
    }
  }

  let workspace: Awaited<ReturnType<typeof createRunWorkspace>> | null = null;
  let kept = false;
  try {
    workspace = await createRunWorkspace(repoRoot, assignment.runId, assignment.workItemId);
    const configRoot = `${workspace.path}-config`;
    const settingsPath = await writePreparedClaudeConfig(configRoot);
    await overlayPreparedConfig(workspace.path, configRoot);
    const claudeConfigDir = process.env.CLAUDE_CONFIG_DIR ?? configRoot;
    const result = await runClaudeHeadless(
      {
        cwd: workspace.path,
        prompt: `Work item: ${assignment.title}\n\n${assignment.body}\n\nMake a minimal change and stop.`,
        instructions: "Implementer agent for myDevToDos.",
        settingsPath,
        maxTurns: maxTurnsFromEnv("MDT_IMPLEMENTER_MAX_TURNS", 8),
        env: buildAgentEnv(process.env, { CLAUDE_CONFIG_DIR: claudeConfigDir, CI: "1" }),
      },
      (event: RunEvent) => {
        const payload =
          event.type === "message" && typeof event.text === "string"
            ? { ...event, text: redactSecrets(event.text) }
            : event;
        events.push({ eventType: event.type, payload });
      },
    );

    const base = {
      sessionId: result.sessionId,
      totalCostUsd: result.chargedCostUsd,
      branch: workspace.branch,
      events,
    };
    // Nothing the agent wrote is deleted unpublished. A worktree that holds changes on
    // top of the commit it started from is kept, whatever ended the run, until a person
    // removes its keep file.
    const keepUnpublished = async (reason: string, message: string): Promise<boolean> => {
      if (!workspace || !(await hasUnpublishedChanges(workspace.path, workspace.baseSha))) {
        return false;
      }
      const parent = await keepWorkspace(workspace.path, `${reason}: ${message}`).catch(() => null);
      kept = parent !== null;
      return kept;
    };
    if (result.status !== "succeeded") {
      await keepUnpublished("agent_session_failed", "The agent session did not succeed.");
      return {
        ...base,
        status: "failed",
        headSha: null,
        workspacePath: kept ? workspace.path : null,
      };
    }
    if (!owner || !repo) {
      events.push({
        eventType: "error",
        payload: {
          message:
            "The agent finished, but GITHUB_OWNER and GITHUB_REPO are not set on this runner, so no candidate was published.",
          reason: "publish_not_configured",
          workspaceKept: await keepUnpublished(
            "publish_not_configured",
            "GITHUB_OWNER and GITHUB_REPO are not set on this runner.",
          ),
        },
      });
      return {
        ...base,
        status: "failed",
        blockedReason: "publish_not_configured",
        headSha: null,
        workspacePath: kept ? workspace.path : null,
      };
    }

    // The session went well; the work is not a candidate until it is a commit with a
    // draft pull request. Everything that can fail here is recorded, and the worktree is
    // kept so nothing the agent wrote is lost with a failed push.
    let headSha: string | null = null;
    try {
      const commit = await commitAgentChanges(
        workspace.path,
        `Work item #${assignment.hostId}: ${assignment.title}`,
        workspace.baseSha,
      );
      events.push({
        eventType: "candidate.committed",
        payload: {
          committed: commit.committed,
          headSha: commit.headSha,
          changedFiles: commit.changedFiles,
        },
      });
      if (!commit.committed) {
        throw new PublishError(
          "no_candidate_changes",
          "The agent session ended without a change to the repository, so there is no candidate to review.",
        );
      }
      const token = await fetchInstallationToken(runnerToken);
      const pr = await pushBranchAndOpenDraftPr({
        repoRoot: workspace.path,
        branch: workspace.branch,
        owner,
        repo,
        issueNumber: assignment.hostId,
        title: assignment.title,
        body: assignment.body,
        installationToken: token ?? undefined,
      });
      headSha = pr.headSha;
      return {
        ...base,
        status: "succeeded",
        headSha,
        workspacePath: null,
        pullRequest: {
          url: pr.url,
          number: pr.number,
          headSha: pr.headSha,
          branch: workspace.branch,
          base: pr.base,
        },
      };
    } catch (error) {
      const reason = error instanceof PublishError ? error.reason : "publish_failed";
      const message = redactSecrets(describe(error));
      await keepUnpublished(reason, message);
      events.push({
        eventType: "error",
        payload: {
          message: kept
            ? `${message} The worktree was kept at ${workspace.path} (branch ${workspace.branch}); remove its keep file to let the runner sweep it.`
            : message,
          reason,
          workspaceKept: kept,
        },
      });
      return {
        ...base,
        status: "failed",
        blockedReason: reason,
        headSha,
        workspacePath: kept ? workspace.path : null,
      };
    }
  } finally {
    if (workspace && !kept) {
      await removeWorkspace(workspace.path, repoRoot, workspace.branch);
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
