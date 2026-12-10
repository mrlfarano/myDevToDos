#!/usr/bin/env bash
# Convert a GitHub App manifest ?code= from /github/app/callback (within one hour).
# Writes an env file with the App id and private key. Usage: ./scripts/convert-github-app-manifest.sh <code> [out-file]
set -euo pipefail
# The output file holds the App private key: create it readable by the owner only.
umask 077
CODE="${1:?usage: $0 <manifest-code> [out-file]}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${2:-$ROOT/github-app.env}"
JSON="$(mktemp)"
trap 'rm -f "$JSON"' EXIT
gh api -X POST "/app-manifests/${CODE}/conversions" >"$JSON"
node - "$JSON" "$OUT" <<'NODE'
const fs = require("node:fs");
const [jsonPath, outPath] = process.argv.slice(2);
const o = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
if (!o.id || !o.pem) {
  // Never print the payload: on success it holds the private key.
  console.error(`unexpected conversion payload keys: ${Object.keys(o).join(", ")}`);
  process.exit(1);
}
const lines = [
  "GITHUB_APP_ID=" + o.id,
  "GITHUB_APP_INSTALLATION_ID=",
  'GITHUB_APP_PRIVATE_KEY="' + String(o.pem).replace(/\r?\n/g, "\\n") + '"',
  "GITHUB_OWNER=" + (process.env.GITHUB_OWNER || "mrlfarano"),
  "GITHUB_REPO=" + (process.env.GITHUB_REPO || "myDevToDos"),
];
fs.writeFileSync(outPath, lines.join("\n") + "\n", { mode: 0o600 });
fs.chmodSync(outPath, 0o600);
console.log("Wrote " + outPath + " (mode 0600)");
console.log(
  "Install the app on the repo, then set GITHUB_APP_INSTALLATION_ID: the number in the page URL" +
    " https://github.com/settings/installations/<id> right after installing (or GET /app/installations with an App JWT).",
);
NODE
