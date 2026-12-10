import { execFile } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { createDraftPullRequest } from "@mydevtodos/core";
import { buildAgentEnv } from "./agent-env.js";

const execFileAsync = promisify(execFile);

let anonymousHome: string | null = null;
/**
 * Git environment that carries no credential at all: no configuration of the user or
 * of the system, no credential helper, no agent socket, and an SSH that cannot answer.
 * What Git reads with it is what the repository gives an anonymous reader.
 */
export function anonymousGitEnv(): NodeJS.ProcessEnv {
  anonymousHome ??= mkdtempSync(join(tmpdir(), "mdt-anonymous-home-"));
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH ?? "",
    HOME: anonymousHome,
    LANG: process.env.LANG ?? "C",
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_SSH_COMMAND: "false",
  };
  if (process.env.TMPDIR) env.TMPDIR = process.env.TMPDIR;
  return env;
}
/** Git arguments that leave no room for a credential helper. */
export const NO_CREDENTIAL_ARGS = ["-c", "credential.helper="];

/** Base branch of draft pull requests; the dogfood runs on a branch other than main. */
export function prBaseBranch(): string {
  return process.env.MDT_PR_BASE ?? "main";
}

/**
 * Git environment for one command.
 *
 * With a token (a run's own installation token): the isolated environment of
 * `anonymousGitEnv()` plus exactly that credential, through a config variable in the
 * environment, never into the remote URL, the process list or an error message. The
 * runner user's Git configuration (global, system, `insteadOf` rewrites, credential
 * helpers) never travels with it, so a configured origin address is fetched as
 * configured.
 *
 * Without a token: the environment of `MDT_PUBLISH_MODE=gh`, where the operator chose
 * the git credentials of the runner's user on purpose; the runner still leaves out what
 * the agent is not given (a socket, a Git variable of the harness).
 */
export function gitAuthEnv(token?: string | null): NodeJS.ProcessEnv {
  if (token) {
    const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
    return {
      ...anonymousGitEnv(),
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.extraHeader",
      GIT_CONFIG_VALUE_0: `Authorization: Basic ${basic}`,
    };
  }
  return buildAgentEnv(process.env, { GIT_TERMINAL_PROMPT: "0" });
}

/** Git hooks of the repository are not run for a push made by the runner. */
const NO_HOOKS = ["-c", "core.hooksPath=/dev/null"];

async function remoteHead(
  repoRoot: string,
  url: string,
  branch: string,
  env: NodeJS.ProcessEnv,
): Promise<string> {
  const { stdout } = await execFileAsync(
    "git",
    [...NO_HOOKS, "ls-remote", url, `refs/heads/${branch}`],
    { cwd: repoRoot, env },
  );
  return stdout.split("\t")[0]?.trim() ?? "";
}

/**
 * Pushes the selected commit to the branch and reads the remote back: the candidate
 * the run reports is the commit the remote branch holds, in every publication mode.
 * A remote that ends up elsewhere is a failed publication, never a reported one.
 */
export async function pushBranchWithToken(params: {
  repoRoot: string;
  branch: string;
  owner: string;
  repo: string;
  token: string;
  sha?: string;
}): Promise<void> {
  const sha =
    params.sha ??
    (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: params.repoRoot })).stdout.trim();
  const url = `https://github.com/${params.owner}/${params.repo}.git`;
  const env = gitAuthEnv(params.token);
  await execFileAsync("git", [...NO_HOOKS, "push", url, `${sha}:refs/heads/${params.branch}`], {
    cwd: params.repoRoot,
    env,
  });
  const remote = await remoteHead(params.repoRoot, url, params.branch, env);
  if (remote !== sha) {
    throw new Error(
      `the remote branch ${params.branch} holds ${remote || "nothing"}, not the candidate ${sha}; the candidate is not published`,
    );
  }
}

export function assertPullRequestHead(params: {
  reported: string | null;
  branch: string;
  sha: string;
  expectedBranch?: string;
  repository?: string | null;
  expectedRepository?: string;
}): void {
  if (!params.reported || params.reported !== params.sha) {
    throw new Error(
      `the pull request is on ${params.reported ?? "no commit"}, not on the candidate ${params.sha}; the candidate is not reported as published`,
    );
  }
  if (params.expectedBranch && params.branch !== params.expectedBranch) {
    throw new Error(
      `the pull request is on branch ${params.branch || "no branch named"}, not on ${params.expectedBranch}; the candidate is not reported as published`,
    );
  }
  if (params.expectedRepository !== undefined && params.repository !== params.expectedRepository) {
    throw new Error(
      `the pull request is on repository ${params.repository ?? "no repository named"}, not on ${params.expectedRepository}; the candidate is not reported as published`,
    );
  }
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
      sha,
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
    // The pull request itself must hold the candidate: its head commit, its branch and
    // its repository, all named by the answer (the branch may have moved between the
    // push and this answer; a later push is not this run's doing, but a pull request
    // on another commit, branch or repository is not reported as this candidate).
    assertPullRequestHead({
      reported: pr.headSha,
      branch: pr.headRef ?? "",
      sha,
      expectedBranch: params.branch,
      repository: pr.headRepository,
      expectedRepository: `${params.owner}/${params.repo}`,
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
  // The commit the run reports, not whatever the local branch points at: the checkout
  // may sit elsewhere (a detached candidate), and the remote must hold what is reported.
  const ghEnv = gitAuthEnv();
  await execFileAsync(
    "git",
    [...NO_HOOKS, "push", "-u", "origin", `${sha}:refs/heads/${params.branch}`, "--force"],
    { cwd: params.repoRoot, env: ghEnv },
  );
  const remote = await remoteHead(params.repoRoot, "origin", params.branch, ghEnv);
  if (remote !== sha) {
    throw new Error(
      `the remote branch ${params.branch} holds ${remote || "nothing"}, not the candidate ${sha}; the candidate is not published`,
    );
  }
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
  const { stdout: numOut } = await execFileAsync(
    "gh",
    [
      "pr",
      "view",
      url,
      "--json",
      "number,headRefOid,headRefName,headRepository,headRepositoryOwner",
    ],
    { cwd: params.repoRoot },
  );
  const pr = JSON.parse(numOut) as {
    number: number;
    headRefOid?: string;
    headRefName?: string;
    headRepository?: { name?: string };
    headRepositoryOwner?: { login?: string };
  };
  assertPullRequestHead({
    reported: pr.headRefOid ?? null,
    branch: pr.headRefName ?? "",
    sha,
    expectedBranch: params.branch,
    repository:
      pr.headRepository?.name && pr.headRepositoryOwner?.login
        ? `${pr.headRepositoryOwner.login}/${pr.headRepository.name}`
        : null,
    expectedRepository: `${params.owner}/${params.repo}`,
  });
  return { url, number: pr.number, headSha: sha, base };
}
