#!/usr/bin/env bash
# Optional live control-plane smokes (Coolify/Hammer URL). Requires matching MDT_RUNNER_SETUP_TOKEN on server.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BASE="${MDT_CONTROL_PLANE_URL:-}"
SETUP="${MDT_RUNNER_SETUP_TOKEN:-}"
if [ -z "$BASE" ] || [ -z "$SETUP" ]; then
  echo "verify-ph1-live: skip (set MDT_CONTROL_PLANE_URL and MDT_RUNNER_SETUP_TOKEN)" >&2
  exit 0
fi
curl -fsS "${BASE%/}/health" >/dev/null
"$ROOT/scripts/ph1-gate-api-smoke-remote.sh"
RUN_TOKEN="verify-ph1-live-$(date +%s)"
curl -fsS -X POST "${BASE%/}/api/v1/runners/register" \
  -H "authorization: Bearer $SETUP" \
  -H 'content-type: application/json' \
  -d "{\"name\":\"verify-ph1-live\",\"token\":\"$RUN_TOKEN\"}" >/dev/null
EXPECT="${EXPECT_INSTALLATION_TOKEN:-503}"
CODE=$(curl -sS -o /tmp/verify-ph1-inst.json -w '%{http_code}' \
  -X POST "${BASE%/}/api/v1/github/installation-token" \
  -H "authorization: Bearer $RUN_TOKEN")
BODY=$(cat /tmp/verify-ph1-inst.json)
if [ "$CODE" != "$EXPECT" ]; then
  echo "verify-ph1-live: expected installation-token HTTP $EXPECT, got $CODE: $BODY" >&2
  exit 1
fi
if [ "$EXPECT" = "503" ] && echo "$BODY" | grep -q github_app_not_configured; then
  echo "verify-ph1-live: ok (gates + installation-token 503 until GITHUB_APP_*)"
elif [ "$EXPECT" = "200" ] && echo "$BODY" | grep -q '"token"'; then
  echo "verify-ph1-live: ok (installation token minted)"
else
  echo "verify-ph1-live: unexpected body for HTTP $EXPECT: $BODY" >&2
  exit 1
fi