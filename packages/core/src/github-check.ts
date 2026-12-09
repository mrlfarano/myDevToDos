import { gateCheckName } from "./gates.js";
import { createInstallationAccessToken, readGitHubAppConfigFromEnv } from "./github-app.js";

const GATE_SUMMARIES = {
  success: "CI success and independent reviewer verdict recorded.",
  pending: "Waiting for CI success and reviewer verdict.",
  failure: "A required CI check failed on this commit.",
} as const;

export async function publishGateCheck(params: {
  owner: string;
  repo: string;
  headSha: string;
  conclusion: "success" | "failure" | "pending";
}): Promise<void> {
  const config = readGitHubAppConfigFromEnv();
  if (!config) {
    return;
  }
  const { token } = await createInstallationAccessToken(config);

  const checkResponse = await fetch(
    `https://api.github.com/repos/${params.owner}/${params.repo}/check-runs`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        name: gateCheckName(),
        head_sha: params.headSha,
        status: params.conclusion === "pending" ? "in_progress" : "completed",
        conclusion: params.conclusion === "pending" ? undefined : params.conclusion,
        output: {
          title: "myDevToDos verify gate",
          summary: GATE_SUMMARIES[params.conclusion],
        },
      }),
    },
  );
  if (!checkResponse.ok) {
    throw new Error(`check run publish failed: HTTP ${checkResponse.status}`);
  }
}
