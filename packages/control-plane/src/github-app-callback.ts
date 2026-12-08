import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import type { FastifyInstance } from "fastify";

const execFileAsync = promisify(execFile);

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
    const root = process.env.MDT_REPO_ROOT ?? process.cwd();
    const convert = `${root}/scripts/convert-github-app-manifest.sh`;
    if (process.env.MDT_GITHUB_APP_AUTO_CONVERT === "1" && existsSync(convert)) {
      try {
        await execFileAsync(convert, [code, `${root}/github-app.env`], { cwd: root });
        return reply
          .type("text/plain")
          .send(
            `GitHub App manifest converted.\n\nWrote ${root}/github-app.env\nInstall the app on the dogfood repo, set GITHUB_APP_INSTALLATION_ID, then merge with scripts/hammer/merge-env-file.sh or Coolify env and restart.`,
          );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return reply.status(500).type("text/plain").send(`Manifest conversion failed: ${message}`);
      }
    }
    return reply
      .type("text/plain")
      .send(
        `GitHub App manifest code received.\n\nConvert it within one hour:\n  ./scripts/convert-github-app-manifest.sh ${code}\n\nThen set GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, and GITHUB_APP_INSTALLATION_ID on the control plane.`,
      );
  });
}
