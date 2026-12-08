#!/usr/bin/env bash
# Push GITHUB_APP_* from github-app.env into Coolify app env (requires Coolify MCP or API token).
# Usage: ./scripts/apply-github-app-env-coolify.sh github-app.env [application-uuid]
set -euo pipefail
FILE="${1:?usage: $0 github-app.env [app-uuid]}"
APP_UUID="${2:-wmdrtshwqrnbqf5rml11bs4y}"
if [ ! -f "$FILE" ]; then
  echo "missing $FILE (run convert-github-app-manifest.sh first)" >&2
  exit 1
fi
echo "Merge $FILE into Coolify application $APP_UUID via manage_env bulk_update, then redeploy."
echo "Keys to set (values from file, not printed here):"
grep -E '^GITHUB_' "$FILE" | cut -d= -f1
echo ""
echo "After deploy: EXPECT_INSTALLATION_TOKEN=200 MDT_CONTROL_PLANE_URL=<url> MDT_RUNNER_SETUP_TOKEN=<token> ./scripts/hammer/installation-token-smoke.sh"
echo "Or: npm run verify:ph1:live (expects 200 when App is configured; script accepts 503 until then — update verify-ph1-live when ready)."