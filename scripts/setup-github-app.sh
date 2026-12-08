#!/usr/bin/env bash
# Print steps to register the myDevToDos GitHub App and capture env vars.
# Requires: gh auth login with repo scope
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MANIFEST="$ROOT/scripts/github-app-manifest.json"
REPO="${GITHUB_OWNER:-mrlfarano}/${GITHUB_REPO:-myDevToDos}"

echo "Repository: $REPO"
echo ""
echo "1. Open GitHub App manifest conversion (browser):"
echo "   https://github.com/settings/apps/new?manifest=$(node -e "console.log(encodeURIComponent(require('fs').readFileSync(process.argv[1],'utf8')))" "$MANIFEST")"
echo ""
echo "2. After creating the app, install it on $REPO (Only select repositories)."
echo ""
echo "3. Fetch installation ID:"
echo "   gh api repos/$REPO/installation --jq .id"
echo ""
echo "4. Download the app private key from the app settings page and set:"
echo "   GITHUB_APP_ID=<app id>"
echo "   GITHUB_APP_INSTALLATION_ID=<from step 3>"
echo "   GITHUB_APP_PRIVATE_KEY=\"-----BEGIN RSA PRIVATE KEY-----\\n...\\n-----END RSA PRIVATE KEY-----\""
echo ""
echo "5. Restart control plane and runner; implementer runs will use POST /api/v1/github/installation-token"