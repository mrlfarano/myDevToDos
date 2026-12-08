import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createDraftPullRequest } from "@mydevtodos/core";

const execFileAsync = promisify(execFile);

export async function pushBranchWithToken(params: {
  repoRoot: string;
  branch: string;
  owner: string;
  repo: string;
  token: string;
}): Promise<void> {
  const remote = `https://x-access-token:${params.token}@github.com/${params.owner}/${params.repo}.git`;
  await execFileAsync("git", ["push", remote, `HEAD:${params.branch}`], {
    cwd: params.repoRoot,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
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
}): Promise<{ url: string; number: number; headSha: string }> {
  const sha = (
    await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: params.repoRoot })
  ).stdout.trim();

  if (params.installationToken) {
    await pushBranchWithToken({
      repoRoot: params.repoRoot,
      branch: params.branch,
      owner: params.owner,
      repo: params.repo,
      token: params.installationToken,
    });
    const prBody = `${params.body}\n\n---\nmyDevToDos issue: #${params.issueNumber}`;
    const pr = await createDraftPullRequest({
      owner: params.owner,
      repo: params.repo,
      title: params.title,
      body: prBody,
      head: params.branch,
      base: "main",
      token: params.installationToken,
    });
    return { url: pr.url, number: pr.number, headSha: sha };
  }

  await execFileAsync("git", ["push", "-u", "origin", params.branch], { cwd: params.repoRoot });
  const prBody = `${params.body}\n\n---\nmyDevToDos issue: #${params.issueNumber}`;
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
      "main",
    ],
    { cwd: params.repoRoot },
  );
  const url = stdout.trim().split("\n").pop() ?? "";
  const { stdout: numOut } = await execFileAsync("gh", ["pr", "view", url, "--json", "number"], {
    cwd: params.repoRoot,
  });
  const number = (JSON.parse(numOut) as { number: number }).number;
  return { url, number, headSha: sha };
}
