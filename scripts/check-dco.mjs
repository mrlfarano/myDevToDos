#!/usr/bin/env node
// Checks that every commit in a pull request carries a Signed-off-by line that matches its author.
// Usage: BASE_SHA=<base> HEAD_SHA=<head> node scripts/check-dco.mjs
// Merge commits are exempt, and so are commits by dependabot[bot]: Dependabot cannot
// sign off, and its pull requests are reviewed like any other.
// Exit code 1 lists the commits that fail and how to fix them.
import { execFileSync } from "node:child_process";

const env = process.env;
const base = env.BASE_SHA;
const head = env.HEAD_SHA;
if (!base || !head) {
  console.error("check-dco: BASE_SHA and HEAD_SHA are required");
  process.exit(2);
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" });
}

const field = "\x01";
const record = "\x1e";
const format = `%H${field}%P${field}%an${field}%ae${field}%B${record}`;
const commits = git("log", "--reverse", `--format=${format}`, `${base}..${head}`)
  .split(record)
  .map((chunk) => chunk.replace(/^\n/, ""))
  .filter((chunk) => chunk.trim());

const failures = [];
for (const chunk of commits) {
  const [hash, parents, name, email, body = ""] = chunk.split(field);
  if (parents.trim().split(/\s+/).filter(Boolean).length > 1) continue; // merge commit
  if (name === "dependabot[bot]") continue; // automated dependency update
  const pattern = /^Signed-off-by:[ \t]*(.+)[ \t]*<([^<>]+)>[ \t]*$/gim;
  const signers = [...body.matchAll(pattern)].map((m) => [m[1].trim(), m[2].trim().toLowerCase()]);
  const ok = signers.some(
    ([signer, mail]) => signer === name.trim() && mail === email.trim().toLowerCase(),
  );
  if (!ok) failures.push({ hash: hash.slice(0, 10), name, email });
}

if (failures.length === 0) {
  console.log(`check-dco: ${commits.length} commit(s) checked, all signed off`);
  process.exit(0);
}
console.error("check-dco: commits without a matching Signed-off-by line:");
for (const failure of failures) {
  console.error(`  ${failure.hash} ${failure.name} <${failure.email}>`);
}
console.error("");
console.error(
  "To fix: add the line 'Signed-off-by: Your Name <you@example.com>' to each listed commit,",
);
console.error("for example with: git rebase --signoff <base branch>");
process.exit(1);
