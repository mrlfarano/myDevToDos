#!/usr/bin/env bash
# T1.15 acceptance 1 and 2 against a running control plane, without GitHub network:
# an item may only leave Verify with CI success and an independent verdict for the
# same commit, and operator routes refuse callers without the setup token.
#
# Needs:   MDT_CONTROL_PLANE_URL, MDT_RUNNER_SETUP_TOKEN, MDT_REVIEWER_SETUP_TOKEN
set -euo pipefail

BASE="${MDT_CONTROL_PLANE_URL:-}"
SETUP="${MDT_RUNNER_SETUP_TOKEN:-}"
REV_SETUP="${MDT_REVIEWER_SETUP_TOKEN:-}"
if [[ -z "$BASE" || -z "$SETUP" || -z "$REV_SETUP" ]]; then
  echo "usage: MDT_CONTROL_PLANE_URL=<url> MDT_RUNNER_SETUP_TOKEN=<token> MDT_REVIEWER_SETUP_TOKEN=<token> $0" >&2
  exit 2
fi
BASE="${BASE%/}"
HOST_ID="${HOST_ID:-$((9100 + RANDOM % 800))}"
WORK="github:${HOST_ID}"
HEAD_SHA="$(openssl rand -hex 20)"
REV_TOKEN="ph1-gate-smoke-${HOST_ID}-$$"

operator() { echo "authorization: Bearer ${SETUP}"; }
reviewer_setup() { echo "authorization: Bearer ${REV_SETUP}"; }
json() { curl -fsS -H 'content-type: application/json' "$@"; }
post_issue() { # $1: stage label, $2: extra curl args (authorization header)
  json -X POST "${BASE}/api/v1/integrations/github/issues" "$2" \
    -d "{\"host\":\"github\",\"hostId\":\"${HOST_ID}\",\"title\":\"PH1 gate smoke\",\"body\":\"Criteria\",\"labels\":[\"agent:delegate\",\"$1\"]}"
}
gate() { json "${BASE}/api/v1/work-items/${WORK}/gate"; }

curl -fsS "${BASE}/health" >/dev/null

# Anonymous callers cannot create work items or runs.
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "${BASE}/api/v1/integrations/github/issues" \
  -H 'content-type: application/json' \
  -d "{\"host\":\"github\",\"hostId\":\"${HOST_ID}\",\"title\":\"no auth\",\"body\":\"x\",\"labels\":[\"agent:delegate\",\"stage:build\"]}")"
[[ "$code" == "401" ]] || { echo "anonymous issue ingest answered ${code}, expected 401" >&2; exit 1; }

# Seed the pull request row that an implementer run would have created (T1.8).
json -X POST "${BASE}/api/v1/smoke/pull-request" -H "$(operator)" \
  -d "{\"workItemId\":\"${WORK}\",\"number\":900,\"url\":\"https://github.com/example/pull/900\",\"headSha\":\"${HEAD_SHA}\",\"branch\":\"mdt/smoke\",\"base\":\"main\"}" >/dev/null

post_issue stage:verify "-H $(operator)" >/dev/null

# Review without evidence is refused, and the refusal names what is missing.
blocked="$(post_issue stage:review "-H $(operator)")"
echo "$blocked" | grep -q gate_blocked || {
  echo "expected gate_blocked, got: $blocked" >&2
  exit 1
}
missing="$(gate | jq -r '.gate.missing | join(",")')"
[[ "$missing" == *independent_verdict* && "$missing" == *ci_success* ]] || {
  echo "expected missing independent_verdict and ci_success, got: ${missing}" >&2
  exit 1
}

json -X POST "${BASE}/api/v1/gates/ci" -H "$(operator)" \
  -d "{\"workItemId\":\"${WORK}\",\"headSha\":\"${HEAD_SHA}\",\"checks\":[{\"name\":\"verify\",\"conclusion\":\"success\",\"app\":{\"slug\":\"github-actions\"}}]}" >/dev/null

json -X POST "${BASE}/api/v1/runners/register" -H "$(reviewer_setup)" \
  -d "{\"name\":\"ph1-gate-smoke-rev-${HOST_ID}\",\"token\":\"${REV_TOKEN}\",\"runnerRole\":\"reviewer\"}" >/dev/null

# A reviewer with its own credential records the verdict for this commit.
json -X POST "${BASE}/api/v1/verdicts" -H "authorization: Bearer ${REV_TOKEN}" \
  -d "{\"workItemId\":\"${WORK}\",\"commitSha\":\"${HEAD_SHA}\",\"verdict\":\"pass\",\"details\":\"smoke\"}" >/dev/null

entered="$(post_issue stage:review "-H $(operator)")"
echo "$entered" | grep -q review_entered || {
  echo "expected review_entered, got: $entered" >&2
  exit 1
}

echo "ph1-gate-api-smoke-remote: ok (work item ${WORK})"
