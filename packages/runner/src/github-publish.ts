import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createDraftPullRequest } from "@mydevtodos/core";

const execFileAsync = promisify(execFile);

/** Base branch of draft pull requests; the dogfood runs on a branch other than main. */
export function prBaseBranch(): string {
  return process.env.MDT_PR_BASE ?? "main";
}

/**
 * Git environment for one command. With a token, the credential goes through a
 * config variable in the environment, never into the remote URL, the process list or an
 * error message.
 */
export function gitAuthEnv(token?: string | null): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
  if (token) {
    const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
    env.GIT_CONFIG_COUNT = "1";
    env.GIT_CONFIG_KEY_0 = "http.extraHeader";
    env.GIT_CONFIG_VALUE_0 = `Authorization: Basic ${basic}`;
  }
  return env;
}

/** Git hooks of the repository are not run for a push made by the runner. */
const NO_HOOKS = ["-c", "core.hooksPath=/dev/null"];

export async function pushBranchWithToken(params: {
  repoRoot: string;
  branch: string;
  owner: string;
  repo: string;
  token: string;
}): Promise<void> {
  await execFileAsync(
    "git",
    [
      ...NO_HOOKS,
      "push",
      `https://github.com/${params.owner}/${params.repo}.git`,
      `HEAD:${params.branch}`,
    ],
    { cwd: params.repoRoot, env: gitAuthEnv(params.token) },
  );
}

export async function pushBranchAndOpenDraftPr(params: {
  repoRoot: string;
  branch: string;
  owner: string;
  repo: string;
  issueNumber: string;
  title: string;
  body: string;
  installationToken?: string;
}): Promise<{ url: string; number: number; headSha: string; base: string }> {
  const sha = (
    await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: params.repoRoot })
  ).stdout.trim();
  const base = prBaseBranch();
  const prBody = `${params.body}\n\n---\nmyDevToDos issue: #${params.issueNumber}`;

  if (params.installationToken) {
    await pushBranchWithToken({
      repoRoot: params.repoRoot,
      branch: params.branch,
      owner: params.owner,
      repo: params.repo,
      token: params.installationToken,
    });
    const pr = await createDraftPullRequest({
      owner: params.owner,
      repo: params.repo,
      title: params.title,
      body: prBody,
      head: params.branch,
      base,
      token: params.installationToken,
    });
    return { url: pr.url, number: pr.number, headSha: sha, base };
  }

  // No installation token means the operator chose MDT_PUBLISH_MODE=gh on this runner:
  // the signed-in gh and the git credentials of the runner's user publish the candidate.
  // It is never the fallback for a token the control plane did not issue.
  if (process.env.MDT_PUBLISH_MODE !== "gh") {
    throw new Error(
      "no installation token for publishing and MDT_PUBLISH_MODE is not gh: nothing was published with other credentials",
    );
  }
  await execFileAsync("git", [...NO_HOOKS, "push", "-u", "origin", params.branch], {
    cwd: params.repoRoot,
    env: gitAuthEnv(),
  });
  const { stdout } = await execFileAsync(
    "gh",
    [
      "pr",
      "create",
      "--draft",
      "--title",
      params.title,
      "--body",
      prBody,
      "--head",
      params.branch,
      "--base",
      base,
    ],
    { cwd: params.repoRoot },
  );
  const url = stdout.trim().split("\n").pop() ?? "";
  const { stdout: numOut } = await execFileAsync("gh", ["pr", "view", url, "--json", "number"], {
    cwd: params.repoRoot,
  });
  const number = (JSON.parse(numOut) as { number: number }).number;
  return { url, number, headSha: sha, base };
}
