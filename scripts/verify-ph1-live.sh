#!/usr/bin/env bash
# Optional live control-plane checks (Hammer or Coolify URL). Skips with exit 0 unless
# MDT_CONTROL_PLANE_URL and both setup tokens are set. EXPECT_INSTALLATION_TOKEN=200
# additionally requires a configured GitHub App.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BASE="${MDT_CONTROL_PLANE_URL:-}"
SETUP="${MDT_RUNNER_SETUP_TOKEN:-}"
REV_SETUP="${MDT_REVIEWER_SETUP_TOKEN:-}"
if [ -z "$BASE" ] || [ -z "$SETUP" ] || [ -z "$REV_SETUP" ]; then
  echo "verify-ph1-live: skip (set MDT_CONTROL_PLANE_URL, MDT_RUNNER_SETUP_TOKEN and MDT_REVIEWER_SETUP_TOKEN)" >&2
  exit 0
fi
curl -fsS "${BASE%/}/health" >/dev/null
# The gate smoke posts CI itself. A control plane with a GitHub App answers 409
# there (it reads CI from GitHub), so the smoke is repeated against a real commit:
# the HEAD of this checkout, which must then have CI.
set +e
"$ROOT/scripts/ph1-gate-api-smoke-remote.sh"
smoke_rc=$?
set -e
if [ "$smoke_rc" -eq 3 ]; then
  MDT_SMOKE_LIVE_CI=1 MDT_REPO_ROOT="${MDT_REPO_ROOT:-$ROOT}" \
    "$ROOT/scripts/ph1-gate-api-smoke-remote.sh"
elif [ "$smoke_rc" -ne 0 ]; then
  exit "$smoke_rc"
fi
RUN_TOKEN="verify-ph1-live-$(date +%s)"
curl -fsS -X POST "${BASE%/}/api/v1/runners/register" \
  -H "authorization: Bearer $SETUP" \
  -H 'content-type: application/json' \
  -d "{\"name\":\"verify-ph1-live\",\"token\":\"$RUN_TOKEN\"}" >/dev/null
EXPECT="${EXPECT_INSTALLATION_TOKEN:-503}"
CODE=$(curl -sS -o /tmp/verify-ph1-inst.json -w '%{http_code}' \
  -X POST "${BASE%/}/api/v1/github/installation-token" \
  -H "authorization: Bearer $RUN_TOKEN" \
  -H 'content-type: application/json' \
  -d '{"repo":"mrlfarano/myDevToDos"}')
if [ "$CODE" != "$EXPECT" ]; then
  echo "installation-token: expected $EXPECT got $CODE: $(cat /tmp/verify-ph1-inst.json)" >&2
  exit 1
fi
if [ "$EXPECT" = "200" ]; then
  grep -q '"token"' /tmp/verify-ph1-inst.json || {
    echo "installation-token: 200 without a token" >&2
    exit 1
  }
else
  grep -q 'github_app_not_configured' /tmp/verify-ph1-inst.json || {
    echo "installation-token: $CODE for a reason other than github_app_not_configured: $(cat /tmp/verify-ph1-inst.json)" >&2
    exit 1
  }
fi
rm -f /tmp/verify-ph1-inst.json
echo "verify-ph1-live: ok (installation token path answered $CODE)"
