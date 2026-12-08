import { type RunEvent, runClaudeHeadless } from "@mydevtodos/adapters-claude";
import { redactSecrets } from "@mydevtodos/core";
import { pushBranchAndOpenDraftPr } from "./github-publish.js";
import { overlayPreparedConfig } from "./overlay-config.js";
import { writePreparedClaudeConfig } from "./prepared-settings.js";
import { REVIEWER_DISALLOWED_TOOLS } from "./reviewer-profile.js";
import { createRunWorkspace, removeWorkspace } from "./workspace.js";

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

export type ExecuteResult = {
  status: "succeeded" | "failed";
  sessionId: string | null;
  totalCostUsd: number | null;
  headSha: string | null;
  branch: string | null;
  workspacePath: string | null;
  events: { eventType: string; payload: unknown }[];
  pullRequest?: { url: string; number: number; headSha: string; branch: string };
};

export async function executeRun(
  assignment: {
    runId: string;
    workItemId: string;
    stageKey: string;
    role: string | null;
    hostId: string;
    title: string;
    body: string;
  },
  runnerToken: string,
): Promise<ExecuteResult> {
  const repoRoot = process.env.MDT_REPO_ROOT ?? process.cwd();
  const owner = process.env.GITHUB_OWNER;
  const repo = process.env.GITHUB_REPO;
  const isReviewer = assignment.role === "reviewer";
  const events: { eventType: string; payload: unknown }[] = [];

  if (isReviewer) {
    const result = await runClaudeHeadless(
      {
        cwd: repoRoot,
        prompt: `Review the acceptance criteria for issue #${assignment.hostId}. Reply with PASS or FAIL only.\n\n${assignment.body}`,
        instructions: "You are an independent reviewer with read-only intent. Do not modify files.",
        maxTurns: 4,
        disallowedTools: [...REVIEWER_DISALLOWED_TOOLS],
        env: {
          ...(process.env.CLAUDE_CONFIG_DIR
            ? { CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR }
            : {}),
        },
      },
      (event: RunEvent) => {
        events.push({ eventType: event.type, payload: event });
      },
    );
    return {
      status: result.status,
      sessionId: result.sessionId,
      totalCostUsd: result.chargedCostUsd,
      headSha: null,
      branch: null,
      workspacePath: null,
      events,
    };
  }

  let workspace: Awaited<ReturnType<typeof createRunWorkspace>> | null = null;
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
        maxTurns: 6,
        env: { CLAUDE_CONFIG_DIR: claudeConfigDir },
      },
      (event: RunEvent) => {
        const payload =
          event.type === "message" && typeof event.text === "string"
            ? { ...event, text: redactSecrets(event.text) }
            : event;
        events.push({ eventType: event.type, payload });
      },
    );

    let pullRequest: ExecuteResult["pullRequest"];
    let headSha: string | null = null;
    if (result.status === "succeeded" && owner && repo) {
      try {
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
        pullRequest = {
          url: pr.url,
          number: pr.number,
          headSha: pr.headSha,
          branch: workspace.branch,
        };
      } catch (error) {
        events.push({
          eventType: "error",
          payload: { message: error instanceof Error ? error.message : String(error) },
        });
      }
    }

    return {
      status: result.status,
      sessionId: result.sessionId,
      totalCostUsd: result.chargedCostUsd,
      headSha,
      branch: workspace.branch,
      workspacePath: workspace.path,
      events,
      pullRequest,
    };
  } finally {
    if (workspace) {
      await removeWorkspace(workspace.path, repoRoot, workspace.branch);
    }
  }
}
