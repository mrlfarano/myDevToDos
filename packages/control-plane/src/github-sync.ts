import type { IssueSnapshot } from "@mydevtodos/core";

type GitHubIssue = {
  number: number;
  title: string;
  body: string | null;
  labels: { name: string }[];
  pull_request?: unknown;
};

export async function fetchOpenIssues(params: {
  token: string;
  owner: string;
  repo: string;
}): Promise<IssueSnapshot[]> {
  const url = `https://api.github.com/repos/${params.owner}/${params.repo}/issues?state=open&per_page=100`;
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${params.token}`,
      "User-Agent": "myDevToDos-control-plane",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`GitHub issues list failed: HTTP ${response.status}`);
  }
  const issues = (await response.json()) as GitHubIssue[];
  const observedAt = new Date().toISOString();
  return issues
    .filter((issue) => !issue.pull_request)
    .map((issue) => ({
      host: "github",
      hostId: String(issue.number),
      title: issue.title,
      body: issue.body ?? "",
      labels: issue.labels.map((label) => label.name),
      observedAt,
    }));
}
