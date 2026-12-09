import type { IssueSnapshot } from "@mydevtodos/core";

type GitHubIssue = {
  number: number;
  title: string;
  body: string | null;
  labels: { name?: string }[];
  pull_request?: unknown;
};

const PER_PAGE = 100;
const MAX_PAGES = 100;

/**
 * Reads every open issue of the repository, following the Link header page by page
 * (up to MAX_PAGES pages of 100; beyond that it stops with an error). Pull requests are not issues for the board.
 */
export async function fetchOpenIssues(params: {
  token: string;
  owner: string;
  repo: string;
}): Promise<IssueSnapshot[]> {
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${params.token}`,
    "User-Agent": "myDevToDos-control-plane",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  let url: string | null =
    `https://api.github.com/repos/${params.owner}/${params.repo}/issues?state=open&per_page=${PER_PAGE}`;
  const issues: GitHubIssue[] = [];
  let pages = 0;
  while (url) {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) {
      throw new Error(`GitHub issues list failed: HTTP ${response.status}`);
    }
    const page = (await response.json()) as GitHubIssue[];
    issues.push(...page);
    pages += 1;
    url = page.length < PER_PAGE ? null : nextPageUrl(response.headers.get("link"));
    // Stopping early would silently drop issues, and with them the stages they are in.
    if (url && pages >= MAX_PAGES) {
      throw new Error(
        `GitHub issues list has more than ${pages} pages; raise MAX_PAGES to read them all`,
      );
    }
  }
  const observedAt = new Date().toISOString();
  return issues
    .filter((issue) => !issue.pull_request)
    .map((issue) => ({
      host: "github",
      hostId: String(issue.number),
      title: issue.title,
      body: issue.body ?? "",
      labels: issue.labels.flatMap((label) => (label.name ? [label.name] : [])),
      observedAt,
    }));
}

/** The rel="next" URL of a GitHub Link header, when there is one. */
export function nextPageUrl(link: string | null): string | null {
  if (!link) return null;
  for (const part of link.split(",")) {
    const match = /<([^>]+)>\s*;\s*rel="next"/.exec(part.trim());
    if (match) return match[1];
  }
  return null;
}
