#!/usr/bin/env node
import type { HealthStatus } from "@mydevtodos/protocol";

const VERSION = "0.0.0";

function usage(): never {
  console.error(`mydevtodos ${VERSION}

Usage:
  mydevtodos health [--control-plane URL] [--runner URL]
  mydevtodos --version`);
  process.exit(2);
}

async function fetchHealth(url: string): Promise<HealthStatus> {
  const response = await fetch(url.replace(/\/$/, ""), {
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${url}`);
  }
  return (await response.json()) as HealthStatus;
}

async function main(argv: string[]) {
  if (argv.includes("--version") || argv.includes("-V")) {
    console.log(VERSION);
    process.exit(0);
  }

  const command = argv[0];
  if (!command || command === "--help" || command === "-h") {
    usage();
  }

  if (command === "health") {
    const controlIndex = argv.indexOf("--control-plane");
    const runnerIndex = argv.indexOf("--runner");
    const controlUrl =
      controlIndex >= 0 && argv[controlIndex + 1]
        ? argv[controlIndex + 1]
        : (process.env.MDT_CONTROL_PLANE_URL ?? "http://127.0.0.1:8080/health");
    const runnerUrl =
      runnerIndex >= 0 && argv[runnerIndex + 1]
        ? argv[runnerIndex + 1]
        : (process.env.MDT_RUNNER_HEALTH_URL ?? "http://127.0.0.1:8081/health");

    const results: { label: string; health: HealthStatus }[] = [];
    results.push({ label: "control-plane", health: await fetchHealth(controlUrl) });
    results.push({ label: "runner", health: await fetchHealth(runnerUrl) });

    let exit = 0;
    for (const { label, health } of results) {
      console.log(`${label}: ${health.status} (${health.service} ${health.version})`);
      if (health.status !== "ok") exit = 1;
    }
    process.exit(exit);
  }

  usage();
}

main(process.argv.slice(2)).catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
