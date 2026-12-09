#!/usr/bin/env node
// The runner child of `npm run dev` (see docs/install.md): started with an
// environment of its own, so the operator secret that the control plane child
// needs never reaches the runner process, where an agent with shell access
// could read it.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

/**
 * The environment of the runner started by `npm run dev`: everything the shell
 * holds except the operator secret. The runner registers with the implementer's
 * secret and refuses to start without it: falling back to the operator's is for
 * checkouts that predate the split, not for this launcher.
 */
export function runnerChildEnv(env) {
  const { MDT_RUNNER_SETUP_TOKEN: operator, ...rest } = env;
  if (!rest.MDT_IMPLEMENTER_SETUP_TOKEN) {
    throw new Error(
      "MDT_IMPLEMENTER_SETUP_TOKEN is not set: npm run dev starts the runner with its own registration secret and never with the operator's (MDT_RUNNER_SETUP_TOKEN). Export both, as docs/install.md shows.",
    );
  }
  return rest;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let env;
  try {
    env = runnerChildEnv(process.env);
  } catch (error) {
    console.error(`dev-runner: ${error.message}`);
    process.exit(2);
  }
  const child = spawn("npm", ["run", "dev", "-w", "@mydevtodos/runner"], {
    stdio: "inherit",
    env,
  });
  const stop = (signal) => () => child.kill(signal);
  process.on("SIGINT", stop("SIGINT"));
  process.on("SIGTERM", stop("SIGTERM"));
  child.on("exit", (code, signal) => {
    process.exitCode = code ?? (signal ? 1 : 0);
  });
}
