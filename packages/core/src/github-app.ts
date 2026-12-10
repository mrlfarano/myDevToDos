import { createSign } from "node:crypto";
import type { Storage } from "@mydevtodos/storage";
export type CheckRunSummary = {
  name: string;
  conclusion: string | null;
  app?: { slug?: string } | null;
};
export type CheckSuiteSummary = {
  id: number;
  status: string;
  conclusion: string | null;
  app?: { slug?: string } | null;
};
export type GitHubAppConfig = {
  appId: string;
  privateKey: string;
  installationId: string;
};
const API_ROOT = "https://api.github.com";
const PER_PAGE = 100;
const MAX_PAGES = 20;
export function readGitHubAppConfigFromEnv(): GitHubAppConfig | null {
  const appId = process.env.GITHUB_APP_ID;
  const privateKey = process.env.GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, "\n");
  const installationId = process.env.GITHUB_APP_INSTALLATION_ID;
  if (!appId || !privateKey || !installationId) return null;
  return { appId, privateKey, installationId };
}
function base64Url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64url");
}
export function createAppJwt(config: GitHubAppConfig): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64Url(JSON.stringify({ iat: now - 60, exp: now + 600, iss: config.appId }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${payload}`);
  signer.end();
  return `${header}.${payload}.${signer.sign(config.privateKey, "base64url")}`;
}
type TokenResponse = { token: string; expires_at: string };
/**
 * Mints an installation token. Only the control plane holds the App private key and
 * mints tokens; a runner receives one only while it owns a running run (see the
 * installation-token route), because a GitHub App installation token carries the
 * whole permission set of the App and cannot be narrowed to one repository or run.
 */
/**
 * A subset of what the installation allows. Left out, GitHub grants a token every
 * permission the App holds on every repository it is installed on.
 */
export type InstallationTokenScope = {
  /** Permission names as in the App's settings, with `read` or `write`. */
  permissions?: Record<string, string>;
  /** Full repository names (`owner/repo`) the token may reach. */
  repositories?: string[];
};
/** What each caller in this system needs from the installation; nothing more. */
export const TOKEN_PERMISSIONS = {
  /** A reviewer reads the candidate; it never writes. */
  reviewerRun: { contents: "read", pull_requests: "read" },
  /** An implementer pushes a branch and opens a draft pull request. */
  implementerRun: { contents: "write", pull_requests: "write" },
  /** The control plane publishes the gate check and reads pull requests. */
  controlPlane: { checks: "write", contents: "read", pull_requests: "read" },
  /** The issue sync lists issues and their labels. */
  issueSync: { issues: "read" },
} as const satisfies Record<string, Record<string, string>>;
/** The served repository, when configured; tokens are then bound to it alone.
 * GitHub expects the bare repository name here (`myDevToDos`), not `owner/name`:
 * the full name is refused with 422 as "not accessible to the parent installation". */
export function servedRepositoryScope(): Pick<InstallationTokenScope, "repositories"> {
  const repo = process.env.GITHUB_REPO?.trim();
  // A token without a repository would reach every repository of the installation.
  // The control plane names the repository it serves, or issues no token at all.
  if (!repo) {
    throw new Error(
      "GITHUB_REPO is not set on the control plane: no installation token is issued for every repository of the installation",
    );
  }
  return { repositories: [repo] };
}
export async function createInstallationAccessToken(
  config: GitHubAppConfig,
  scope: InstallationTokenScope,
): Promise<{ token: string; expiresAt: string }> {
  const jwt = createAppJwt(config);
  // Every token says what it may do and where. A token for every permission, or for
  // every repository of the installation, is never issued, whatever a caller forgets
  // to ask for.
  if (
    !scope.permissions ||
    Object.keys(scope.permissions).length === 0 ||
    !scope.repositories ||
    scope.repositories.length === 0
  ) {
    throw new Error(
      "installation token scope is required: the permissions of one caller and the repositories it may touch",
    );
  }
  const body: InstallationTokenScope = {
    permissions: scope.permissions,
    repositories: scope.repositories,
  };
  const response = await fetch(
    `${API_ROOT}/app/installations/${config.installationId}/access_tokens`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${jwt}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!response.ok) {
    throw new Error(`installation token failed: HTTP ${response.status}`);
  }
  const responseJson = (await response.json()) as TokenResponse;
  return { token: responseJson.token, expiresAt: responseJson.expires_at };
}
type Headers = Record<string, string>;
function apiHeaders(token: string, json: boolean): Headers {
  return {
    authorization: `Bearer ${token}`,
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
    "user-agent": "mydevtodos-control-plane",
    ...(json ? { "content-type": "application/json" } : {}),
  };
}
async function readJson<T>(response: Response, what: string): Promise<T> {
  if (!response.ok) {
    throw new Error(`${what} failed: HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}
/**
 * Reads every page of a list endpoint; a large check list is not silently cut.
 * GitHub wraps lists in an object (`{ total_count, check_runs: [...] }`); a bare
 * array, as test doubles and some proxies return, is accepted too.
 */
async function readAllPages<T>(
  path: string,
  token: string,
  what: string,
  listKey: string,
): Promise<T[]> {
  const items: T[] = [];
  let complete = false;
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const separator = path.includes("?") ? "&" : "?";
    const response = await fetch(
      `${API_ROOT}${path}${separator}per_page=${PER_PAGE}&page=${page}`,
      {
        headers: apiHeaders(token, false),
        signal: AbortSignal.timeout(30_000),
      },
    );
    const body = await readJson<unknown>(response, what);
    const batch = Array.isArray(body)
      ? (body as T[])
      : (((body as Record<string, unknown>)[listKey] as T[] | undefined) ?? []);
    items.push(...batch);
    if (batch.length < PER_PAGE) {
      complete = true;
      break;
    }
  }
  if (!complete) {
    throw new Error(`${what}: more than ${MAX_PAGES} pages; a partial list is not evaluated`);
  }
  return items;
}
export async function listCommitCheckRuns(params: {
  owner: string;
  repo: string;
  ref: string;
  token: string;
}): Promise<CheckRunSummary[]> {
  type Raw = { name: string; conclusion: string | null; app?: { slug?: string } | null };
  const runs = await readAllPages<Raw>(
    `/repos/${params.owner}/${params.repo}/commits/${params.ref}/check-runs`,
    params.token,
    "check-runs",
    "check_runs",
  );
  return runs.map((run) => ({
    name: run.name,
    conclusion: run.conclusion,
    app: run.app ?? null,
  }));
}
/** Check suites tell whether GitHub Actions finished creating and running its jobs. */
export async function listCommitCheckSuites(params: {
  owner: string;
  repo: string;
  ref: string;
  token: string;
}): Promise<CheckSuiteSummary[]> {
  type Raw = {
    id: number;
    status: string;
    conclusion: string | null;
    app?: { slug?: string } | null;
  };
  const suites = await readAllPages<Raw>(
    `/repos/${params.owner}/${params.repo}/commits/${params.ref}/check-suites`,
    params.token,
    "check-suites",
    "check_suites",
  );
  return suites.map((suite) => ({
    id: suite.id,
    status: suite.status,
    conclusion: suite.conclusion,
    app: suite.app ?? null,
  }));
}
/**
 * Whether the GitHub Actions suites for a commit are complete. `undefined` means no
 * Actions suite exists for the commit (unknown), `false` means one is still running.
 */
/** The suites GitHub Actions created for the commit; other apps' suites are not CI. */
export function githubActionsSuites(suites: CheckSuiteSummary[]): CheckSuiteSummary[] {
  return suites.filter((suite) => suite.app?.slug === "github-actions");
}

export function githubActionsSuitesCompleted(suites: CheckSuiteSummary[]): boolean | undefined {
  const actions = githubActionsSuites(suites);
  if (actions.length === 0) return undefined;
  return actions.every((suite) => suite.status === "completed");
}
export type PullRequestHead = {
  number: number;
  state: string;
  headSha: string;
  headRef: string | null;
  baseRef: string | null;
  htmlUrl: string;
};
/** The pull request as GitHub sees it now; `null` when it no longer exists. */
/**
 * The pull request a link names in the served repository, or `null`. The link must be
 * the web address of one pull request there; another host, another repository or
 * another kind of page is not a candidate.
 */
export function pullRequestNumberOf(url: string, owner: string, repo: string): number | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.hostname !== (process.env.GITHUB_HOST ?? "github.com")
  ) {
    return null;
  }
  const match = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)(?:\/files)?\/?$/.exec(parsed.pathname);
  if (!match || decodeURIComponent(match[1]) !== owner || decodeURIComponent(match[2]) !== repo) {
    return null;
  }
  const number = Number(match[3]);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}
export async function getPullRequestHead(params: {
  owner: string;
  repo: string;
  number: number;
  token: string;
}): Promise<PullRequestHead | null> {
  const response = await fetch(
    `${API_ROOT}/repos/${params.owner}/${params.repo}/pulls/${params.number}`,
    { headers: apiHeaders(params.token, false), signal: AbortSignal.timeout(30_000) },
  );
  if (response.status === 404) return null;
  type Raw = {
    number: number;
    state: string;
    html_url: string;
    head: { sha?: string; ref?: string };
    base?: { ref?: string };
  };
  const body = await readJson<Raw>(response, "pull request read");
  // The answer must be this pull request of this repository: anything else (another
  // number, a link elsewhere, a head without a commit) is not evidence of a candidate.
  // The link in the answer is held to the same rule as the link on the card.
  if (
    body?.number !== params.number ||
    typeof body.state !== "string" ||
    typeof body.head?.sha !== "string" ||
    body.head.sha.length < 7 ||
    typeof body.html_url !== "string" ||
    pullRequestNumberOf(body.html_url, params.owner, params.repo) !== params.number
  ) {
    throw new Error(
      `pull request read: the answer is not pull request #${params.number} of ${params.owner}/${params.repo}`,
    );
  }
  return {
    number: body.number,
    state: body.state,
    headSha: body.head?.sha ?? "",
    headRef: body.head?.ref ?? null,
    baseRef: body.base?.ref ?? null,
    htmlUrl: body.html_url,
  };
}
export type CheckRunBody = {
  name: string;
  headSha: string;
  status: "in_progress" | "completed";
  conclusion?: "success" | "failure" | "neutral" | "cancelled" | "timed_out" | "skipped";
  title: string;
  summary: string;
};
export async function createCheckRun(
  params: CheckRunBody & {
    owner: string;
    repo: string;
    token: string;
  },
): Promise<{ id: number }> {
  const response = await fetch(`${API_ROOT}/repos/${params.owner}/${params.repo}/check-runs`, {
    method: "POST",
    headers: apiHeaders(params.token, true),
    body: JSON.stringify({
      name: params.name,
      head_sha: params.headSha,
      status: params.status,
      conclusion: params.status === "completed" ? params.conclusion : undefined,
      output: { title: params.title, summary: params.summary },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = await readJson<{ id: number }>(response, "check run create");
  return { id: body.id };
}
/** Updates one existing check run; `false` when GitHub no longer knows it. */
export async function updateCheckRun(
  params: CheckRunBody & {
    owner: string;
    repo: string;
    token: string;
    id: number;
  },
): Promise<boolean> {
  const response = await fetch(
    `${API_ROOT}/repos/${params.owner}/${params.repo}/check-runs/${params.id}`,
    {
      method: "PATCH",
      headers: apiHeaders(params.token, true),
      body: JSON.stringify({
        name: params.name,
        status: params.status,
        conclusion: params.status === "completed" ? params.conclusion : undefined,
        output: { title: params.title, summary: params.summary },
      }),
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (response.status === 404) return false;
  await readJson<{ id: number }>(response, "check run update");
  return true;
}
export async function createDraftPullRequest(params: {
  owner: string;
  repo: string;
  title: string;
  body: string;
  head: string;
  base: string;
  token: string;
}): Promise<{
  url: string;
  number: number;
  headSha: string | null;
  headRef: string | null;
  headRepository: string | null;
}> {
  const response = await fetch(`${API_ROOT}/repos/${params.owner}/${params.repo}/pulls`, {
    method: "POST",
    headers: apiHeaders(params.token, true),
    body: JSON.stringify({
      title: params.title,
      body: params.body,
      head: params.head,
      base: params.base,
      draft: true,
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = await readJson<{
    html_url: string;
    number: number;
    head?: { sha?: string; ref?: string; repo?: { full_name?: string } };
  }>(response, "draft PR");
  return {
    url: body.html_url,
    number: body.number,
    headSha: body.head?.sha ?? null,
    headRef: body.head?.ref ?? null,
    headRepository: body.head?.repo?.full_name ?? null,
  };
}
/** The stored id of the gate check run of one commit, so refreshes update it in place. */
export function getGateCheckRunId(
  storage: Storage,
  workItemId: string,
  headSha: string,
): number | null {
  const row = storage.db
    .prepare(`SELECT check_run_id FROM gate_check_runs WHERE work_item_id = ? AND head_sha = ?`)
    .get(workItemId, headSha) as { check_run_id: number } | undefined;
  return row?.check_run_id ?? null;
}
/** The check run stored for a commit, with what it last published. */
export function getGateCheckRun(
  storage: Storage,
  workItemId: string,
  headSha: string,
): { checkRunId: number; conclusion: string | null; summary: string | null } | null {
  const row = storage.db
    .prepare(
      `SELECT check_run_id, conclusion, detail FROM gate_check_runs
       WHERE work_item_id = ? AND head_sha = ?`,
    )
    .get(workItemId, headSha) as
    | { check_run_id: number; conclusion: string | null; detail: string | null }
    | undefined;
  return row
    ? { checkRunId: row.check_run_id, conclusion: row.conclusion, summary: row.detail }
    : null;
}
export function saveGateCheckRunId(
  storage: Storage,
  workItemId: string,
  headSha: string,
  checkRunId: number,
  published?: { conclusion: string | null; summary: string },
): void {
  storage.db
    .prepare(
      `INSERT INTO gate_check_runs (work_item_id, head_sha, check_run_id, conclusion, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(work_item_id, head_sha) DO UPDATE SET
         check_run_id = excluded.check_run_id,
         conclusion = excluded.conclusion,
         detail = excluded.detail`,
    )
    .run(
      workItemId,
      headSha,
      checkRunId,
      published?.conclusion ?? null,
      published?.summary ?? null,
      new Date().toISOString(),
    );
}
