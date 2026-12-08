import type { FastifyInstance } from "fastify";

/** Manifest flow helper: GitHub redirects here with ?code= after app creation. */
export function registerGitHubAppCallback(app: FastifyInstance): void {
  app.get<{ Querystring: { code?: string } }>("/github/app/callback", async (request, reply) => {
    const code = request.query.code;
    if (!code) {
      return reply
        .status(400)
        .type("text/plain")
        .send("Missing ?code= from GitHub manifest redirect");
    }
    return reply
      .type("text/plain")
      .send(
        `GitHub App manifest code received.\n\nConvert it within one hour:\n  gh api -X POST /app-manifests/${code}/conversions\n\nThen set GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, and GITHUB_APP_INSTALLATION_ID on the control plane.`,
      );
  });
}
