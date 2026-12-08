#!/usr/bin/env node
import { execFileSync } from "node:child_process";
/**
 * T1.8 read-path smoke: list check-runs for a ref using GITHUB_TOKEN (gh PAT fallback).
 * Usage: npm run build && GITHUB_OWNER=... GITHUB_REPO=... node scripts/github-check-runs-smoke.mjs [ref]
 */
import { evaluateCiChecks, listCommitCheckRuns } from "@mydevtodos/core";

const owner = process.env.GITHUB_OWNER ?? "mrlfarano";
const repo = process.env.GITHUB_REPO ?? "myDevToDos";
const ref =
  process.argv[2] ??
  execFileSync("gh", ["api", `repos/${owner}/${repo}/commits/main`, "--jq", ".sha"], {
    encoding: "utf8",
  }).trim();

let token = process.env.GITHUB_TOKEN;
if (!token) {
  token = execFileSync("gh", ["auth", "token"], { encoding: "utf8" }).trim();
}

const checks = await listCommitCheckRuns({ owner, repo, ref, token });
console.log(`ref ${ref.slice(0, 7)}: ${checks.length} check run(s)`);
for (const check of checks) {
  console.log(`  - ${check.name}: ${check.conclusion ?? "pending"} (${check.app?.slug ?? "?"})`);
}
const gate = evaluateCiChecks(checks);
console.log(`evaluateCiChecks: ${gate}`);
if (gate === "pending") {
  console.log(
    "note: gate expects a GitHub Actions check named 'ci' or 'verify' (.github/workflows/ci.yml job verify)",
  );
}
