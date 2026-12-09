import { type RunEvent, runClaudeHeadless } from "@mydevtodos/adapters-claude";
import { type RunAssignment, redactSecrets } from "@mydevtodos/core";
import { pushBranchAndOpenDraftPr } from "./github-publish.js";
import { overlayPreparedConfig } from "./overlay-config.js";
import { writePreparedClaudeConfig } from "./prepared-settings.js";
import { reviewCandidate } from "./review-candidate.js";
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

/**
 * What an agent process may see of the runner's environment (T1.11). The runner process
 * holds the GitHub App private key and the setup tokens; an agent with shell access on
 * the same host must not read them out of its own environment. Model credentials and
 * the settings Claude Code needs stay; everything else is dropped.
 */
const AGENT_ENV_ALLOWLIST = [
  /^PATH$/,
  /^HOME$/,
  /^USER$/,
  /^LOGNAME$/,
  /^SHELL$/,
  /^(LANG|LC_.*)$/,
  /^TERM$/,
  /^COLORTERM$/,
  /^(TMPDIR|TEMP|TMP)$/,
  /^XDG_.*$/,
  /^(NO_COLOR|CI)$/,
  /^ANTHROPIC_(API_KEY|AUTH_TOKEN|BASE_URL)$/,
  /^CLAUDE_CODE_.*$/,
  /^CLAUDE_CONFIG_DIR$/,
  /^HTTPS?_PROXY$/i,
  /^NO_PROXY$/i,
  /^SSH_AUTH_SOCK$/,
  /^GIT_/,
];

export function buildAgentEnv(
  base: NodeJS.ProcessEnv,
  extra: Record<string, string> = {},
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(base)) {
    if (value !== undefined && AGENT_ENV_ALLOWLIST.some((pattern) => pattern.test(key))) {
      env[key] = value;
    }
  }
  return { ...env, ...extra };
}

function maxTurnsFromEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export type ExecuteResult = {
  status: "succeeded" | "failed";
  sessionId: string | null;
  totalCostUsd: number | null;
  headSha: string | null;
  branch: string | null;
  workspacePath: string | null;
  events: { eventType: string; payload: unknown }[];
  pullRequest?: { url: string; number: number; headSha: string; branch: string; base: string };
  verdict?: { verdict: "pass" | "fail"; commitSha: string; details: string };
};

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
        sessionId: null,
        totalCostUsd: null,
        headSha: null,
        branch: null,
        workspacePath: null,
        events,
      };
    }
    const token = await fetchInstallationToken(runnerToken);
    const result = await reviewCandidate({
      repoRoot,
      assignment,
      candidate,
      installationToken: token,
      maxTurns: maxTurnsFromEnv("MDT_REVIEWER_MAX_TURNS", 16),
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
        maxTurns: maxTurnsFromEnv("MDT_IMPLEMENTER_MAX_TURNS", 8),
        env: buildAgentEnv(process.env, { CLAUDE_CONFIG_DIR: claudeConfigDir }),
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
          base: pr.base,
        };
      } catch (error) {
        events.push({
          eventType: "error",
          payload: {
            message: redactSecrets(error instanceof Error ? error.message : String(error)),
          },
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
