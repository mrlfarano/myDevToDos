#!/usr/bin/env node
// The runner child of `npm run dev` (see docs/install.md), started through tsx
// because the environment rule lives in the runner package: with an environment
// of its own, so the operator secret that the control plane child needs never
// reaches the runner process, where an agent with shell access could read it.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runnerChildEnv } from "../packages/runner/src/dev-runner-env.ts";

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
