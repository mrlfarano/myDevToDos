import { spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { runnerChildEnv } from "./dev-runner-env.js";

const launcher = fileURLToPath(new URL("../../../scripts/dev-runner.mjs", import.meta.url));
const repositoryRoot = fileURLToPath(new URL("../../../", import.meta.url));
const roots: string[] = [];

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

describe("the runner child of npm run dev", () => {
  it("starts with the implementer's secret and without the operator's", () => {
    const env = runnerChildEnv({
      PATH: "/bin",
      MDT_RUNNER_SETUP_TOKEN: "operator-secret",
      MDT_IMPLEMENTER_SETUP_TOKEN: "implementer-secret",
      HOME: "/home/someone",
    });
    expect(env).toEqual({
      PATH: "/bin",
      MDT_IMPLEMENTER_SETUP_TOKEN: "implementer-secret",
      HOME: "/home/someone",
    });
  });

  it("gives a reviewer runner its own secret and neither of the others", () => {
    const env = runnerChildEnv(
      {
        PATH: "/bin",
        MDT_RUNNER_SETUP_TOKEN: "operator-secret",
        MDT_IMPLEMENTER_SETUP_TOKEN: "implementer-secret",
        MDT_REVIEWER_SETUP_TOKEN: "reviewer-secret",
        MDT_RUNNER_ROLE: "reviewer",
      },
      "reviewer",
    );
    expect(env).toEqual({
      PATH: "/bin",
      MDT_RUNNER_ROLE: "reviewer",
      MDT_REVIEWER_SETUP_TOKEN: "reviewer-secret",
    });
    expect(() =>
      runnerChildEnv(
        {
          MDT_RUNNER_SETUP_TOKEN: "operator-secret",
          MDT_IMPLEMENTER_SETUP_TOKEN: "implementer-secret",
        },
        "reviewer",
      ),
    ).toThrow("MDT_REVIEWER_SETUP_TOKEN is not set");
  });

  it("gives an implementer runner no reviewer secret", () => {
    const env = runnerChildEnv({
      MDT_RUNNER_SETUP_TOKEN: "operator-secret",
      MDT_IMPLEMENTER_SETUP_TOKEN: "implementer-secret",
      MDT_REVIEWER_SETUP_TOKEN: "reviewer-secret",
    });
    expect(env).toEqual({ MDT_IMPLEMENTER_SETUP_TOKEN: "implementer-secret" });
  });

  it("gives neither role the GitHub App signing key", () => {
    // The key signs on the control plane; a runner process started from a shell that
    // holds it (App-configured source mode) must not inherit it.
    for (const role of ["implementer", "reviewer"] as const) {
      const env = runnerChildEnv({
        PATH: "/bin",
        MDT_RUNNER_SETUP_TOKEN: "operator-secret",
        MDT_IMPLEMENTER_SETUP_TOKEN: "implementer-secret",
        MDT_REVIEWER_SETUP_TOKEN: "reviewer-secret",
        MDT_RUNNER_ROLE: role,
        GITHUB_APP_ID: "123",
        GITHUB_APP_PRIVATE_KEY: "-----BEGIN RSA PRIVATE KEY-----not-a-key",
        GITHUB_APP_INSTALLATION_ID: "456",
      });
      expect(env.GITHUB_APP_PRIVATE_KEY).toBeUndefined();
      expect(JSON.stringify(env)).not.toContain("not-a-key");
      expect(env.GITHUB_APP_ID).toBe("123");
    }
  });

  it("gives no runner role the board credential, and the sync token only to gh publication", () => {
    const base = {
      PATH: "/bin",
      MDT_IMPLEMENTER_SETUP_TOKEN: "implementer-secret",
      MDT_BOARD_TOKEN: "board-secret",
      GITHUB_TOKEN: "sync-secret",
      GH_TOKEN: "gh-secret",
      GITHUB_ENTERPRISE_TOKEN: "enterprise-secret",
      GH_ENTERPRISE_TOKEN: "gh-enterprise-secret",
    };
    for (const publishMode of [undefined, "app", "gh"]) {
      const env = runnerChildEnv(
        publishMode === undefined ? base : { ...base, MDT_PUBLISH_MODE: publishMode },
      );
      expect(env.MDT_BOARD_TOKEN).toBeUndefined();
      // The issue-sync credential of a control plane without an App: gh publication is
      // the one mode that publishes with this user's gh, which may read GITHUB_TOKEN.
      expect(env.GITHUB_TOKEN).toBe(publishMode === "gh" ? "sync-secret" : undefined);
      expect(env.GH_TOKEN).toBe(publishMode === "gh" ? "gh-secret" : undefined);
      expect(env.GITHUB_ENTERPRISE_TOKEN).toBe(
        publishMode === "gh" ? "enterprise-secret" : undefined,
      );
      expect(env.GH_ENTERPRISE_TOKEN).toBe(
        publishMode === "gh" ? "gh-enterprise-secret" : undefined,
      );
    }
    const reviewer = runnerChildEnv(
      { ...base, MDT_REVIEWER_SETUP_TOKEN: "reviewer-secret", MDT_RUNNER_ROLE: "reviewer" },
      "reviewer",
    );
    expect(reviewer.GITHUB_TOKEN).toBeUndefined();
    expect(reviewer.GH_TOKEN).toBeUndefined();
    expect(reviewer.GITHUB_ENTERPRISE_TOKEN).toBeUndefined();
    expect(reviewer.GH_ENTERPRISE_TOKEN).toBeUndefined();
    expect(reviewer.MDT_BOARD_TOKEN).toBeUndefined();
  });

  it("refuses to start without the implementer's secret, whatever else is set", () => {
    expect(() => runnerChildEnv({ MDT_RUNNER_SETUP_TOKEN: "operator-secret" })).toThrow(
      "never with the operator's",
    );
  });

  it("hands the real launcher process no operator secret", async () => {
    // A stand-in npm on the PATH writes the environment it was started with.
    const root = await mkdtemp(join(tmpdir(), "mdt-dev-launcher-"));
    roots.push(root);
    const dump = join(root, "seen.json");
    const bin = join(root, "bin");
    await mkdir(bin);
    await writeFile(
      join(bin, "npm"),
      `#!/usr/bin/env node
require("node:fs").writeFileSync(${JSON.stringify(dump)}, JSON.stringify({ args: process.argv.slice(2), env: process.env }));
`,
    );
    await chmod(join(bin, "npm"), 0o755);
    const result = spawnSync(process.execPath, ["--import", "tsx", launcher], {
      cwd: repositoryRoot,
      env: {
        PATH: `${bin}:${process.env.PATH ?? ""}`,
        HOME: root,
        MDT_RUNNER_SETUP_TOKEN: "operator-secret",
        MDT_IMPLEMENTER_SETUP_TOKEN: "implementer-secret",
        MDT_RUNNER_STUB: "1",
      },
      encoding: "utf8",
    });
    expect(result.status).toBe(0);
    const seen = JSON.parse(await readFile(dump, "utf8")) as {
      args: string[];
      env: Record<string, string | undefined>;
    };
    expect(seen.args).toEqual(["run", "dev", "-w", "@mydevtodos/runner"]);
    expect(seen.env.MDT_RUNNER_SETUP_TOKEN).toBeUndefined();
    expect(JSON.stringify(seen)).not.toContain("operator-secret");
    expect(seen.env.MDT_IMPLEMENTER_SETUP_TOKEN).toBe("implementer-secret");
    expect(seen.env.MDT_RUNNER_STUB).toBe("1");
  });

  it("stops with a message when the implementer's secret is missing", () => {
    const result = spawnSync(process.execPath, ["--import", "tsx", launcher], {
      cwd: repositoryRoot,
      env: { PATH: process.env.PATH ?? "", MDT_RUNNER_SETUP_TOKEN: "operator-secret" },
      encoding: "utf8",
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("MDT_IMPLEMENTER_SETUP_TOKEN is not set");
    expect(result.stderr).not.toContain("operator-secret");
  });
});
