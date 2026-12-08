import { createSign } from "node:crypto";

export type CheckRunSummary = {
  name: string;
  conclusion: string | null;
  app?: { slug?: string } | null;
};

export type GitHubAppConfig = {
  appId: string;
  privateKey: string;
  installationId: string;
};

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

export async function createInstallationAccessToken(
  config: GitHubAppConfig,
): Promise<{ token: string; expiresAt: string }> {
  const jwt = createAppJwt(config);
  const response = await fetch(
    `https://api.github.com/app/installations/${config.installationId}/access_tokens`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${jwt}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
      },
    },
  );
  if (!response.ok) {
    throw new Error(`installation token failed: HTTP ${response.status}`);
  }
  const body = (await response.json()) as { token: string; expires_at: string };
  return { token: body.token, expiresAt: body.expires_at };
}

export async function listCommitCheckRuns(params: {
  owner: string;
  repo: string;
  ref: string;
  token: string;
}): Promise<CheckRunSummary[]> {
  const response = await fetch(
    `https://api.github.com/repos/${params.owner}/${params.repo}/commits/${params.ref}/check-runs`,
    {
      headers: {
        authorization: `Bearer ${params.token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "mydevtodos-control-plane",
      },
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!response.ok) {
    throw new Error(`check-runs failed: HTTP ${response.status}`);
  }
  const body = (await response.json()) as {
    check_runs: {
      name: string;
      conclusion: string | null;
      app?: { slug?: string };
    }[];
  };
  return body.check_runs.map((run) => ({
    name: run.name,
    conclusion: run.conclusion,
    app: run.app ?? null,
  }));
}

export async function createDraftPullRequest(params: {
  owner: string;
  repo: string;
  title: string;
  body: string;
  head: string;
  base: string;
  token: string;
}): Promise<{ url: string; number: number }> {
  const response = await fetch(
    `https://api.github.com/repos/${params.owner}/${params.repo}/pulls`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${params.token}`,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "mydevtodos-runner",
      },
      body: JSON.stringify({
        title: params.title,
        body: params.body,
        head: params.head,
        base: params.base,
        draft: true,
      }),
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (!response.ok) {
    throw new Error(`draft PR failed: HTTP ${response.status}`);
  }
  const body = (await response.json()) as { html_url: string; number: number };
  return { url: body.html_url, number: body.number };
}
