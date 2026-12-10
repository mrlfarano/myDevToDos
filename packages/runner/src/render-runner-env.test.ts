import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";

// The deploy host renders one file for the runner process from the control plane's
// .env. The runner's environment decides what an agent with shell access can read.
const script = fileURLToPath(
  new URL("../../../scripts/hammer/render-runner-env.sh", import.meta.url),
);
const roots: string[] = [];

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function host(envFile: string, role = "implementer") {
  const root = await mkdtemp(join(tmpdir(), "mdt-render-"));
  roots.push(root);
  await writeFile(join(root, ".env"), envFile);
  const run = () =>
    spawnSync("bash", [script], {
      encoding: "utf8",
      env: { ...process.env, MDT_DEPLOY_DEST: root, MDT_RUNNER_ROLE: role },
    });
  const rendered = async () => readFile(join(root, ".env.runner"), "utf8");
  return { root, run, rendered };
}

const fullEnv = `PORT=9080
MDT_RUNNER_SETUP_TOKEN=operator-secret
MDT_IMPLEMENTER_SETUP_TOKEN=implementer-secret
MDT_REVIEWER_SETUP_TOKEN=reviewer-secret
GITHUB_APP_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----"
GITHUB_APP_INSTALLATION_ID=190751840
GITHUB_REPO=myDevToDos
MDT_RUNNER_NAME=hammer-runner
MDT_REQUIRED_CI_CHECKS="verify (22),verify (24)"
ANTHROPIC_API_KEY=sk-ant-example
`;

it("gives an implementer runner its own registration secret, and no operator secret", async () => {
  const { run, rendered } = await host(fullEnv);
  const result = run();
  expect(result.status).toBe(0);
  const env = await rendered();
  expect(env).toContain("MDT_IMPLEMENTER_SETUP_TOKEN=implementer-secret\n");
  expect(env).not.toContain("operator-secret");
  expect(env).not.toContain("reviewer-secret");
  expect(env).not.toContain("PRIVATE KEY");
  // The agent needs the model key. The CI names are the control plane's business.
  expect(env).toContain("ANTHROPIC_API_KEY=sk-ant-example");
  expect(env).not.toContain("MDT_REQUIRED_CI_CHECKS");
});

it("gives a reviewer runner the reviewer secret and nothing of the implementer", async () => {
  const { run, rendered } = await host(fullEnv, "reviewer");
  expect(run().status).toBe(0);
  const env = await rendered();
  expect(env).toContain("MDT_REVIEWER_SETUP_TOKEN=reviewer-secret\n");
  expect(env).not.toContain("implementer-secret");
  expect(env).not.toContain("operator-secret");
});

it("stops, and leaves the previous file, when the implementer secret is missing", async () => {
  const withoutImplementer = fullEnv.replace(
    "MDT_IMPLEMENTER_SETUP_TOKEN=implementer-secret\n",
    "",
  );
  const { run, rendered, root } = await host(withoutImplementer);
  await writeFile(join(root, ".env.runner"), "previous: untouched\n");
  const result = run();
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("MDT_IMPLEMENTER_SETUP_TOKEN");
  expect(result.stderr).toContain("operator token is not given to a runner");
  expect(await rendered()).toBe("previous: untouched\n");
});
