#!/usr/bin/env bash
# T1.15/T1.16 gate over a live control plane URL (Coolify, Hammer LAN, local).
# Seeds PR row via POST /api/v1/smoke/pull-request (setup token); no SSH/sqlite.
set -euo pipefail
BASE="${MDT_CONTROL_PLANE_URL:?set MDT_CONTROL_PLANE_URL (e.g. http://mydevtodos.100-73-225-0.sslip.io)}"
BASE="${BASE%/}"
SETUP="${MDT_RUNNER_SETUP_TOKEN:?set MDT_RUNNER_SETUP_TOKEN to match control plane}"

HOST_ID="${PH1_GATE_HOST_ID:-$((9100 + RANDOM % 800))}"
WORK="github:${HOST_ID}"
HEAD_SHA="$(openssl rand -hex 20)"
REV_TOKEN="ph1-gate-smoke-${HOST_ID}"

json() { curl -fsS -H 'content-type: application/json' "$@"; }
auth() { echo "authorization: Bearer $1"; }

json -X POST "${BASE}/api/v1/smoke/pull-request" \
  -H "$(auth "$SETUP")" \
  -d "{\"workItemId\":\"${WORK}\",\"number\":900,\"url\":\"https://github.com/example/pull/smoke\",\"headSha\":\"${HEAD_SHA}\",\"branch\":\"mdt/smoke\"}" >/dev/null

json -X POST "${BASE}/api/v1/integrations/github/issues" \
  -d "{\"host\":\"github\",\"hostId\":\"${HOST_ID}\",\"title\":\"PH1 gate smoke\",\"body\":\"Criteria\",\"labels\":[\"agent:delegate\",\"stage:verify\"]}" >/dev/null

blocked="$(json -X POST "${BASE}/api/v1/integrations/github/issues" \
  -d "{\"host\":\"github\",\"hostId\":\"${HOST_ID}\",\"title\":\"PH1 gate smoke\",\"body\":\"Criteria\",\"labels\":[\"agent:delegate\",\"stage:review\"]}")"
echo "$blocked" | grep -q gate_blocked || {
  echo "expected gate_blocked, got: $blocked" >&2
  exit 1
}

json -X POST "${BASE}/api/v1/gates/ci" \
  -d "{\"workItemId\":\"${WORK}\",\"headSha\":\"${HEAD_SHA}\",\"checks\":[{\"name\":\"verify\",\"conclusion\":\"success\",\"app\":{\"slug\":\"github-actions\"}}]}" >/dev/null

json -X POST "${BASE}/api/v1/runners/register" \
  -H "$(auth "$SETUP")" \
  -d "{\"name\":\"ph1-gate-smoke-rev\",\"token\":\"${REV_TOKEN}\",\"runnerRole\":\"reviewer\"}" >/dev/null

json -X POST "${BASE}/api/v1/verdicts" \
  -H "$(auth "$REV_TOKEN")" \
  -d "{\"workItemId\":\"${WORK}\",\"commitSha\":\"${HEAD_SHA}\",\"verdict\":\"pass\",\"details\":\"smoke\"}" >/dev/null

entered="$(json -X POST "${BASE}/api/v1/integrations/github/issues" \
  -d "{\"host\":\"github\",\"hostId\":\"${HOST_ID}\",\"title\":\"PH1 gate smoke\",\"body\":\"Criteria\",\"labels\":[\"agent:delegate\",\"stage:review\"]}")"
echo "$entered" | grep -q review_entered || {
  echo "expected review_entered, got: $entered" >&2
  exit 1
}

echo "ph1-gate-api-smoke-remote: ok (work item ${WORK})"