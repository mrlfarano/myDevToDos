#!/usr/bin/env bash
# Convert a GitHub App manifest ?code= from /github/app/callback (within 1 hour).
# Usage: ./scripts/convert-github-app-manifest.sh <code> [out-file]
set -euo pipefail
CODE="${1:?usage: $0 <manifest-code> [out-file]}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${2:-$ROOT/github-app.env}"
JSON="$(mktemp)"
trap 'rm -f "$JSON"' EXIT
gh api -X POST "/app-manifests/${CODE}/conversions" >"$JSON"
node -e "
const fs = require('fs');
const o = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));
if (!o.id || !o.pem) {
  console.error('unexpected conversion payload:', o);
  process.exit(1);
}
const lines = [
  'GITHUB_APP_ID=' + o.id,
  'GITHUB_APP_INSTALLATION_ID=',
  'GITHUB_APP_PRIVATE_KEY=\"' + String(o.pem).replace(/\r?\n/g, '\\\\n') + '\"',
  'GITHUB_OWNER=' + (process.env.GITHUB_OWNER || 'mrlfarano'),
  'GITHUB_REPO=' + (process.env.GITHUB_REPO || 'myDevToDos'),
];
fs.writeFileSync(process.argv[2], lines.join('\n') + '\n');
console.log('Wrote ' + process.argv[2]);
console.log('Install the app on the repo, then set GITHUB_APP_INSTALLATION_ID (settings URL or gh api /repos/{owner}/{repo}/installation).');
" "$JSON" "$OUT"