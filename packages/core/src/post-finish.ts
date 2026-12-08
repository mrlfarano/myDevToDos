import type { Storage } from "@mydevtodos/storage";
import { canLeaveVerify, recordCiStatus } from "./gates.js";
import { getPullRequest, refreshCiCacheFromChecks } from "./github.js";
import {
  createInstallationAccessToken,
  listCommitCheckRuns,
  readGitHubAppConfigFromEnv,
} from "./github-app.js";
import { publishGateCheck } from "./github-check.js";
import type { RunnerRow } from "./runners.js";
import { submitVerdict } from "./verdicts.js";

function verdictFromEvents(
  events: { eventType: string; payload: unknown }[],
): "pass" | "fail" | null {
  const texts: string[] = [];
  for (const event of events) {
    if (event.eventType !== "message" && event.eventType !== "result") continue;
    const payload = event.payload as { text?: string };
    if (typeof payload.text === "string") texts.push(payload.text);
  }
  const joined = texts.join("\n").toUpperCase();
  if (/\bPASS\b/.test(joined) && !/\bFAIL\b/.test(joined)) return "pass";
  if (/\bFAIL\b/.test(joined)) return "fail";
  return null;
}

async function githubToken(): Promise<string | null> {
  const app = readGitHubAppConfigFromEnv();
  if (app) {
    const { token } = await createInstallationAccessToken(app);
    return token;
  }
  const pat = process.env.GITHUB_TOKEN;
  return pat && pat.length > 0 ? pat : null;
}

export async function syncCiForWorkItem(storage: Storage, workItemId: string): Promise<void> {
  const owner = process.env.GITHUB_OWNER;
  const repo = process.env.GITHUB_REPO;
  const pr = getPullRequest(storage, workItemId);
  if (!owner || !repo || !pr?.headSha) return;
  const token = await githubToken();
  if (!token) return;
  const checks = await listCommitCheckRuns({ owner, repo, ref: pr.headSha, token });
  refreshCiCacheFromChecks(storage, workItemId, pr.headSha, checks);
  const gate = canLeaveVerify(storage, workItemId);
  await publishGateCheck({
    owner,
    repo,
    headSha: pr.headSha,
    conclusion: gate.allowed ? "success" : "pending",
  }).catch(() => undefined);
}

export async function tryAutoReviewerVerdict(
  storage: Storage,
  runner: RunnerRow,
  workItemId: string,
  events: { eventType: string; payload: unknown }[] | undefined,
): Promise<void> {
  if (runner.runnerRole !== "reviewer" || !events) return;
  const verdict = verdictFromEvents(events);
  if (!verdict) return;
  const pr = getPullRequest(storage, workItemId);
  if (!pr?.headSha) return;
  submitVerdict(storage, runner, workItemId, pr.headSha, verdict);
}

export async function publishGateIfReviewEntered(
  storage: Storage,
  workItemId: string,
  previousStage: string | null,
  newStage: string | null,
): Promise<void> {
  if (newStage?.toLowerCase() !== "review" || previousStage?.toLowerCase() === "review") return;
  const owner = process.env.GITHUB_OWNER;
  const repo = process.env.GITHUB_REPO;
  const pr = getPullRequest(storage, workItemId);
  if (!owner || !repo || !pr?.headSha) return;
  const gate = canLeaveVerify(storage, workItemId);
  if (!gate.allowed) return;
  await publishGateCheck({ owner, repo, headSha: pr.headSha, conclusion: "success" }).catch(
    () => undefined,
  );
}

export async function invalidateCiOnHeadChange(
  storage: Storage,
  workItemId: string,
  newHeadSha: string,
): Promise<void> {
  const pr = getPullRequest(storage, workItemId);
  if (pr?.headSha && pr.headSha !== newHeadSha) {
    recordCiStatus(storage, workItemId, newHeadSha, "pending");
  }
}
