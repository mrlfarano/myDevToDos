#!/usr/bin/env bash
# Live checks of a deployed control plane: health, the gate flow (T1.15), runner
# registration, and that the installation-token route refuses an idle runner and the
# GitHub App check answers for the operator.
#
# Needs:   MDT_CONTROL_PLANE_URL, MDT_RUNNER_SETUP_TOKEN, MDT_REVIEWER_SETUP_TOKEN
#          MDT_IMPLEMENTER_SETUP_TOKEN when the control plane separates registration
#          from operation (the operator token is the fallback of an older checkout)
# Optional: MDT_SMOKE_LIVE_CI=1 (see ph1-gate-api-smoke-remote.sh), MDT_SMOKE_CI_WAIT.
# The GitHub App check expects 503 without an App and 200 with one, as the control
# plane reports it through the gate smoke.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BASE="${MDT_CONTROL_PLANE_URL:-}"
SETUP="${MDT_RUNNER_SETUP_TOKEN:-}"
if [[ -z "$BASE" || -z "$SETUP" || -z "${MDT_REVIEWER_SETUP_TOKEN:-}" ]]; then
  echo "verify-ph1-live: skipped (set MDT_CONTROL_PLANE_URL, MDT_RUNNER_SETUP_TOKEN and MDT_REVIEWER_SETUP_TOKEN to run)"
  exit 0
fi
BASE="${BASE%/}"

code="$(curl -s -o /dev/null -w '%{http_code}' "${BASE}/health")"
[[ "$code" == "200" ]] || { echo "health answered ${code}" >&2; exit 1; }

# Exit 3 means the control plane reads CI from GitHub; the smoke is then repeated
# against a real commit. `set -e` must not stop the script on that code. Only a
# configured GitHub App provides that read, so the operator check must answer 200 then.
app_expect=503
[ "${MDT_SMOKE_LIVE_CI:-0}" = "1" ] && app_expect=200
smoke=0
"$ROOT/scripts/ph1-gate-api-smoke-remote.sh" || smoke=$?
if [ "$smoke" = "3" ]; then
  app_expect=200
  echo "verify-ph1-live: the control plane reads CI from GitHub; repeating the smoke against the repository's smoke fixture pull request"
  MDT_SMOKE_LIVE_CI=1 MDT_REPO_ROOT="${MDT_REPO_ROOT:-$ROOT}" "$ROOT/scripts/ph1-gate-api-smoke-remote.sh"
elif [ "$smoke" != "0" ]; then
  exit "$smoke"
fi

# Registration works with the implementer secret (the operator token only where no
# separate secret exists). The identity is random and revoked at the end.
TOKEN="$(openssl rand -hex 32)"
IMPLEMENTER_SETUP="${MDT_IMPLEMENTER_SETUP_TOKEN:-$SETUP}"
RUNNER_ID="$(curl -fsS -X POST "${BASE}/api/v1/runners/register" -H 'content-type: application/json' \
  -H "authorization: Bearer ${IMPLEMENTER_SETUP}" \
  -d "{\"name\":\"verify-ph1-live-$(openssl rand -hex 4)\",\"token\":\"${TOKEN}\",\"runnerRole\":\"implementer\"}" | jq -r .runnerId)"
cleanup() {
  curl -s -o /dev/null -X DELETE "${BASE}/api/v1/runners/${RUNNER_ID}" -H "authorization: Bearer ${SETUP}" || true
}
trap cleanup EXIT

# An idle runner never receives an installation token; the response body is not kept.
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "${BASE}/api/v1/github/installation-token" \
  -H "authorization: Bearer ${TOKEN}")"
[[ "$code" == "403" ]] || { echo "installation token for an idle runner answered ${code}, expected 403" >&2; exit 1; }

# The operator check tells whether the GitHub App is configured, without a token value.
body="$(curl -s -w '\n%{http_code}' -X POST "${BASE}/api/v1/github/app-check" -H "authorization: Bearer ${SETUP}")"
code="$(printf '%s' "$body" | tail -n1)"
if [ "$app_expect" = "200" ]; then
  [[ "$code" == "200" ]] || { echo "github app-check answered ${code}, expected 200: $(printf '%s' "$body" | head -n1)" >&2; exit 1; }
  printf '%s' "$body" | head -n1 | grep -q '"expiresAt"' || { echo "app-check without expiresAt" >&2; exit 1; }
else
  [[ "$code" == "503" ]] || { echo "github app-check answered ${code}, expected 503 without a GitHub App" >&2; exit 1; }
fi

echo "verify-ph1-live: ok (gate flow, registration, idle runner refused, app-check answered ${code})"
