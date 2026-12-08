#!/usr/bin/env bash
# Print steps to register the myDevToDos GitHub App and capture env vars.
# Requires: gh auth login with repo scope
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MANIFEST="$ROOT/scripts/github-app-manifest.json"
REPO="${GITHUB_OWNER:-mrlfarano}/${GITHUB_REPO:-myDevToDos}"
# Hammer dogfood defaults to Tailscale Funnel (HTTPS); override for local/docker.
BASE="${MDT_PUBLIC_URL:-${MDT_HAMMER_PUBLIC_URL:-https://hammer.tailf3701e.ts.net}}"
BASE="${BASE%/}"
CALLBACK="${BASE}/github/app/callback"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
node -e "
const fs = require('fs');
const m = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));
m.redirect_url = process.argv[2];
m.callback_url = process.argv[2];
fs.writeFileSync(process.argv[3], JSON.stringify(m, null, 2));
" "$MANIFEST" "$CALLBACK" "$TMP"

echo "Repository: $REPO"
echo "Control plane callback base: $BASE"
echo ""
echo "1. Open GitHub App manifest conversion (browser):"
echo "   https://github.com/settings/apps/new?manifest=$(node -e "console.log(encodeURIComponent(require('fs').readFileSync(process.argv[1],'utf8')))" "$TMP")"
echo ""
echo "   Hammer (Funnel): MDT_PUBLIC_URL=https://hammer.tailf3701e.ts.net $0"
echo "   Local/docker:   MDT_PUBLIC_URL=http://localhost:8080 $0"
echo ""
echo "2. After creating the app, install it on $REPO (Only select repositories)."
echo ""
echo "3. Installation ID (pick one):"
echo "   a) https://github.com/settings/installations — open myDevToDos; ID is in the URL"
echo "   b) gh api /app/installations (if available for your token)"
echo ""
echo "4. Download the app private key from the app settings page and set on control plane .env:"
echo "   GITHUB_APP_ID=<app id>"
echo "   GITHUB_APP_INSTALLATION_ID=<installation id>"
echo "   GITHUB_APP_PRIVATE_KEY=\"-----BEGIN RSA PRIVATE KEY-----\\n...\\n-----END RSA PRIVATE KEY-----\""
echo "   GITHUB_OWNER=${GITHUB_OWNER:-mrlfarano}"
echo "   GITHUB_REPO=${GITHUB_REPO:-myDevToDos}"
echo ""
echo "5. Restart control plane and runner; implementer runs use POST /api/v1/github/installation-token"
echo "   Gate publish (mydevtodos/gates) requires App credentials on the control plane."