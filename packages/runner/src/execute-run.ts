import { type RunEvent, runClaudeHeadless } from "@mydevtodos/adapters-claude";
import { type RunAssignment, redactSecrets } from "@mydevtodos/core";
import {
  commitAgentChanges,
  filesOutsideTheTree,
  forDisplay,
  hasUnpublishedChanges,
  leftovers,
  overlayFilesInDiff,
  preserveHistory,
} from "./agent-commit.js";
import { pushBranchAndOpenDraftPr } from "./github-publish.js";
import { overlayPreparedConfig } from "./overlay-config.js";
import { writePreparedClaudeConfig } from "./prepared-settings.js";
import { reviewCandidate } from "./review-candidate.js";
import { createRunWorkspace, keepWorkspace, removeWorkspace } from "./workspace.js";

type InstallationToken = { token: string } | { error: string; status: number | null };

/**
 * Asks the control plane for the token of this run. A refusal or a failed request is
 * returned with its reason and never read as "publish with whatever this user has".
 */
async function fetchInstallationToken(runnerToken: string): Promise<InstallationToken> {
  const base = (process.env.MDT_CONTROL_PLANE_URL ?? "http://127.0.0.1:8080").replace(/\/$/, "");
  if (!runnerToken) return { error: "the runner has no session token", status: null };
  try {
    const response = await fetch(`${base}/api/v1/github/installation-token`, {
      method: "POST",
      headers: { authorization: `Bearer ${runnerToken}` },
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await response.json().catch(() => ({}))) as {
      token?: unknown;
      error?: unknown;
      message?: unknown;
    };
    if (!response.ok || typeof body.token !== "string") {
      const code = typeof body.error === "string" ? body.error : `HTTP ${response.status}`;
      const detail = typeof body.message === "string" ? `: ${body.message}` : "";
      return { error: `${code}${detail}`, status: response.status };
    }
    return { token: body.token };
  } catch (error) {
    return { error: describe(error), status: null };
  }
}

/** How a candidate reaches GitHub: through a token of this run (default) or, by the
 * operator's explicit choice on this runner, through the signed-in gh and git. */
export type PublishMode = "app" | "gh";
export function publishMode(): PublishMode {
  return process.env.MDT_PUBLISH_MODE === "gh" ? "gh" : "app";
}
export function assertPublishMode(): PublishMode {
  const raw = process.env.MDT_PUBLISH_MODE;
  if (raw !== undefined && raw !== "app" && raw !== "gh") {
    throw new Error(`MDT_PUBLISH_MODE is "${raw}"; it is app (default) or gh`);
  }
  return publishMode();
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
  | "installation_token_refused"
  | "overlay_committed"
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
    const minted = await fetchInstallationToken(runnerToken);
    if ("error" in minted) {
      // Without a token the candidate is read as an anonymous reader reads a public
      // repository, or not at all: never with a credential of the runner's user.
      events.push({
        eventType: "error",
        payload: {
          message: `installation token not issued for the review (${minted.error}); the candidate is read without any credential, as a public repository allows or not at all`,
          reason: "installation_token_refused",
        },
      });
    }
    try {
      const result = await reviewCandidate({
        repoRoot,
        assignment,
        candidate,
        installationToken: "token" in minted ? minted.token : null,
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
  let published = false;
  let publishedSha: string | null = null;
  // Nothing the agent wrote is deleted unpublished. A worktree that holds changes on
  // top of the commit it started from is kept, whatever ended the run, until a person
  // removes its keep file.
  const keepUnpublished = async (reason: string, message: string): Promise<boolean> => {
    if (
      !workspace ||
      !(await hasUnpublishedChanges(workspace.path, workspace.baseSha, workspace.branch))
    ) {
      return false;
    }
    // The intent to keep is what protects the work. A keep file that could not be
    // written (read-only parent, full disk) must not hand the worktree to cleanup;
    // the sweep keeps it as long as it holds unpublished work, and says so.
    let unmarked: string | null = null;
    await keepWorkspace(workspace.path, `${reason}: ${message}`).catch((error: unknown) => {
      unmarked = describe(error);
    });
    kept = true;
    if (unmarked) {
      events.push({
        eventType: "error",
        payload: {
          message: `the worktree ${workspace.path} is kept, but its keep file could not be written (${unmarked}); the sweep keeps it while it holds unpublished work`,
        },
      });
    }
    return kept;
  };
  // Names for the record are read as a person reads them (UTF-8); the comparison
  // that decided to keep the tree ran on bytes.
  const filesOf = async (path: string): Promise<string[]> =>
    filesOutsideTheTree(path)
      .then((files) => files.map(forDisplay))
      .catch(() => ["?"]);
  // The run ended without deciding what to do with the work (an exception left the
  // path above): the worktree stays when it holds unpublished work, and also when
  // that cannot be established.
  const preserveOnUncertainty = async (): Promise<void> => {
    if (!workspace || kept || published) return;
    let unpublished: boolean;
    try {
      unpublished = await hasUnpublishedChanges(
        workspace.path,
        workspace.baseSha,
        workspace.branch,
      );
    } catch {
      unpublished = true;
    }
    if (unpublished) {
      await keepUnpublished(
        "run_ended_unexpectedly",
        "The run ended before its work was published.",
      );
    }
  };
  try {
    workspace = await createRunWorkspace(repoRoot, assignment.runId, assignment.workItemId);
    const configRoot = `${workspace.path}-config`;
    const settingsPath = await writePreparedClaudeConfig(configRoot);
    await overlayPreparedConfig(workspace.path, configRoot);
    const claudeConfigDir = process.env.CLAUDE_CONFIG_DIR ?? configRoot;
    let result: Awaited<ReturnType<typeof runClaudeHeadless>>;
    try {
      result = await runClaudeHeadless(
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
    } catch (error) {
      // The session itself failed (no runtime, a crash): the run fails with the reason
      // on record, and whatever the agent wrote before that is kept.
      const message = redactSecrets(describe(error));
      await keepUnpublished("agent_session_error", message);
      events.push({
        eventType: "error",
        payload: { message, reason: "agent_session_error", workspaceKept: kept },
      });
      return {
        sessionId: null,
        totalCostUsd: null,
        branch: workspace.branch,
        status: "failed",
        headSha: null,
        workspacePath: kept ? workspace.path : null,
        events,
      };
    }

    const base = {
      sessionId: result.sessionId,
      totalCostUsd: result.chargedCostUsd,
      branch: workspace.branch,
      events,
    };
    if (result.error) {
      // The process did not run at all (no such executable): the reason goes on record.
      events.push({
        eventType: "error",
        payload: { message: result.error, reason: "agent_process_not_started" },
      });
    }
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
        { repoRoot, runId: assignment.runId },
      );
      events.push({
        eventType: "candidate.committed",
        payload: {
          committed: commit.committed,
          headSha: commit.headSha,
          changedFiles: commit.changedFiles,
        },
      });
      if (commit.stagedDraftRef) {
        events.push({
          eventType: "recovery.refs",
          payload: {
            message: `a staged version that differed from the files on disk is kept under ${commit.stagedDraftRef} in ${repoRoot}`,
            refs: [commit.stagedDraftRef],
          },
        });
      }
      if (!commit.committed) {
        throw new PublishError(
          "no_candidate_changes",
          "The agent session ended without a change to the repository, so there is no candidate to review.",
        );
      }
      // The runner's own configuration never becomes part of a candidate.
      const overlay = await overlayFilesInDiff(workspace.path, workspace.baseSha);
      if (overlay.length > 0) {
        throw new PublishError(
          "overlay_committed",
          `The agent committed runner configuration (${overlay.slice(0, 5).join(", ")}${overlay.length > 5 ? ", …" : ""}); the candidate is not published as it is.`,
        );
      }
      let installationToken: string | undefined;
      if (publishMode() === "app") {
        const minted = await fetchInstallationToken(runnerToken);
        if ("error" in minted) {
          throw new PublishError(
            "installation_token_refused",
            `The control plane did not issue an installation token for this run (${minted.error}); nothing was published.`,
          );
        }
        installationToken = minted.token;
      } else {
        events.push({
          eventType: "publish.mode",
          payload: {
            mode: "gh",
            message:
              "MDT_PUBLISH_MODE=gh: the candidate is published with the gh and git credentials of the runner's user",
          },
        });
      }
      const pr = await pushBranchAndOpenDraftPr({
        repoRoot: workspace.path,
        branch: workspace.branch,
        owner,
        repo,
        issueNumber: assignment.hostId,
        title: assignment.title,
        body: assignment.body,
        installationToken,
      });
      headSha = pr.headSha;
      published = true;
      publishedSha = pr.headSha;
      // A published candidate is what was committed; files the agent left outside
      // the commit (notes, drafts, anything excluded from the candidate) are not
      // published with it. They stay where they are, in a kept worktree.
      // What the published commit does not hold stays: files outside the tree (also
      // ones git was told not to look at), commits on the assigned branch beyond it,
      // commits in the worktree's history on no branch. A publication says nothing
      // about those, and the worktree is their only record.
      const left = await leftovers(workspace.path, headSha, workspace.branch).catch(
        () => "its state cannot be read",
      );
      if (left) {
        await keepWorkspace(
          workspace.path,
          `not_published: ${left}; the candidate is ${headSha}`,
        ).catch(() => undefined);
        kept = true;
        events.push({
          eventType: "candidate.files_left",
          payload: {
            message: `the candidate is published; the worktree remains, because ${left} (in ${workspace.path}, branch ${workspace.branch}, candidate ${headSha})`,
            files: await filesOf(workspace.path),
            workspacePath: workspace.path,
          },
        });
      }
      return {
        ...base,
        status: "succeeded",
        headSha,
        workspacePath: kept ? workspace.path : null,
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
    await preserveOnUncertainty();
    if (workspace && !kept) {
      // Commits only this worktree's history remembers (made and reset, made on a
      // detached checkout) get a recovery ref in the repository before the worktree,
      // and with it their last reference, goes. When that cannot be established the
      // worktree stays.
      const tip = publishedSha ?? workspace.baseSha;
      let refs: string[] | null = null;
      try {
        refs = await preserveHistory(
          repoRoot,
          workspace.path,
          assignment.runId,
          tip,
          workspace.branch,
        );
      } catch (error) {
        events.push({
          eventType: "error",
          payload: {
            message: `the worktree ${workspace.path} is kept: ${describe(error)}`,
            reason: "history_unknown",
          },
        });
        await keepWorkspace(workspace.path, `history_unknown: ${describe(error)}`).catch(
          () => undefined,
        );
      }
      if (refs) {
        if (refs.length > 0) {
          events.push({
            eventType: "recovery.refs",
            payload: {
              message: `commits only the worktree's history remembered are kept under ${refs.join(", ")} in ${repoRoot}`,
              refs,
            },
          });
        }
        await removeWorkspace(workspace.path, repoRoot, workspace.branch);
      }
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
