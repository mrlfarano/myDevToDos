#!/usr/bin/env bash
# T1.15 acceptance 1 and 2 against a running control plane, with a simulated reviewer
# runner: an item may only leave Verify with CI success and an independent verdict for
# the same commit, and operator routes refuse callers without the setup token.
#
# Needs:   MDT_CONTROL_PLANE_URL, MDT_RUNNER_SETUP_TOKEN, MDT_REVIEWER_SETUP_TOKEN
# Optional: MDT_SMOKE_LIVE_CI=1
#   With a GitHub App the control plane reads CI itself and refuses caller-supplied
#   checks, so the smoke then uses a real commit and waits for its CI to conclude.
#   MDT_REPO_ROOT (checkout whose HEAD is the commit; default .),
#   MDT_SMOKE_CI_WAIT seconds (480).
#
# The reviewer identity lasts for this run only: a random token, revoked at the end.
# The smoke card is archived at the end, so the board keeps only real work.
set -euo pipefail

BASE="${MDT_CONTROL_PLANE_URL:-}"
SETUP="${MDT_RUNNER_SETUP_TOKEN:-}"
REV_SETUP="${MDT_REVIEWER_SETUP_TOKEN:-}"
if [[ -z "$BASE" || -z "$SETUP" || -z "$REV_SETUP" ]]; then
  echo "usage: MDT_CONTROL_PLANE_URL=<url> MDT_RUNNER_SETUP_TOKEN=<token> MDT_REVIEWER_SETUP_TOKEN=<token> $0" >&2
  exit 2
fi
BASE="${BASE%/}"
LIVE_CI="${MDT_SMOKE_LIVE_CI:-0}"
HOST_ID="${HOST_ID:-$((9100 + RANDOM % 800))}"
WORK="github:${HOST_ID}"
REV_TOKEN="$(openssl rand -hex 32)"
RUNNER_ID=""
# The seeded pull request uses an URL outside the served repository on purpose: the
# control plane publishes gate checks only for its own pull requests, so a smoke
# never leaves a check run on the real commit.
HEAD_SHA="$(openssl rand -hex 20)"
if [ "$LIVE_CI" = "1" ]; then
  HEAD_SHA="$(git -C "${MDT_REPO_ROOT:-.}" rev-parse HEAD)"
fi
PR_NUMBER=900
PR_URL="https://github.com/example/pull/900"

operator() { echo "authorization: Bearer ${SETUP}"; }
reviewer_setup() { echo "authorization: Bearer ${REV_SETUP}"; }
reviewer() { echo "authorization: Bearer ${REV_TOKEN}"; }
json() { curl -fsS -H 'content-type: application/json' "$@"; }
post_issue() { # $1: stage label; operator routes need the setup token
  json -X POST "${BASE}/api/v1/integrations/github/issues" -H "$(operator)" \
    -d "{\"host\":\"github\",\"hostId\":\"${HOST_ID}\",\"title\":\"PH1 gate smoke\",\"body\":\"Criteria\",\"labels\":[\"agent:delegate\",\"$1\"]}"
}
gate() { json "${BASE}/api/v1/work-items/${WORK}/gate"; }

cleanup() {
  # Best effort: the card leaves the board and the reviewer identity stops working.
  curl -s -o /dev/null -X POST "${BASE}/api/v1/work-items/${WORK}/archive" -H "$(operator)" || true
  if [ -n "$RUNNER_ID" ]; then
    curl -s -o /dev/null -X DELETE "${BASE}/api/v1/runners/${RUNNER_ID}" -H "$(operator)" || true
  fi
}
trap cleanup EXIT

curl -fsS "${BASE}/health" >/dev/null

# Anonymous callers cannot create work items or runs.
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "${BASE}/api/v1/integrations/github/issues" \
  -H 'content-type: application/json' \
  -d "{\"host\":\"github\",\"hostId\":\"${HOST_ID}\",\"title\":\"no auth\",\"body\":\"x\",\"labels\":[\"agent:delegate\",\"stage:build\"]}")"
[[ "$code" == "401" ]] || { echo "anonymous issue ingest answered ${code}, expected 401" >&2; exit 1; }

# Seed the pull request row that an implementer run would have created (T1.8).
json -X POST "${BASE}/api/v1/smoke/pull-request" -H "$(operator)" \
  -d "{\"workItemId\":\"${WORK}\",\"number\":${PR_NUMBER},\"url\":\"${PR_URL}\",\"headSha\":\"${HEAD_SHA}\",\"branch\":\"mdt/smoke\",\"base\":\"main\"}" >/dev/null

post_issue stage:verify >/dev/null

# Review without evidence is refused, and the refusal names what is missing.
blocked="$(post_issue stage:review)"
echo "$blocked" | grep -q gate_blocked || {
  echo "expected gate_blocked, got: $blocked" >&2
  exit 1
}
missing="$(gate | jq -r '.gate.missing | join(",")')"
[[ "$missing" == *independent_verdict* ]] || {
  echo "expected missing independent_verdict, got: ${missing}" >&2
  exit 1
}

if [ "$LIVE_CI" != "1" ]; then
  code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "${BASE}/api/v1/gates/ci" \
    -H 'content-type: application/json' -H "$(operator)" \
    -d "{\"workItemId\":\"${WORK}\",\"headSha\":\"${HEAD_SHA}\",\"checks\":[{\"name\":\"verify\",\"conclusion\":\"success\",\"app\":{\"slug\":\"github-actions\"}}]}")"
  if [ "$code" = "409" ]; then
    echo "ph1-gate-api-smoke-remote: this control plane reads CI from GitHub (GitHub App configured)." >&2
    echo "Rerun with MDT_SMOKE_LIVE_CI=1 from a checkout whose HEAD has CI." >&2
    exit 3
  fi
  [[ "$code" == "200" ]] || { echo "gates/ci answered ${code}, expected 200" >&2; exit 1; }
fi

# A reviewer runner with its own credential claims the reviewer run queued for Verify
# and delivers its verdict with the run result (T1.16), bound to the candidate commit.
RUNNER_ID="$(json -X POST "${BASE}/api/v1/runners/register" -H "$(reviewer_setup)" \
  -d "{\"name\":\"ph1-gate-smoke-rev-${HOST_ID}\",\"token\":\"${REV_TOKEN}\",\"runnerRole\":\"reviewer\"}" | jq -r .runnerId)"
assignment="$(json -X POST "${BASE}/api/v1/runners/heartbeat" -H "$(reviewer)" -d '{}')"
[[ "$(echo "$assignment" | jq -r '.assignment.workItemId')" == "$WORK" ]] || {
  echo "reviewer run was not handed out: $assignment" >&2
  exit 1
}
[[ "$(echo "$assignment" | jq -r '.assignment.candidate.headSha')" == "$HEAD_SHA" ]] || {
  echo "handed-out candidate differs from the seeded commit: $assignment" >&2
  exit 1
}
RUN_ID="$(echo "$assignment" | jq -r .assignment.runId)"
completed="$(json -X POST "${BASE}/api/v1/runs/${RUN_ID}/complete" -H "$(reviewer)" \
  -d "{\"status\":\"succeeded\",\"sessionId\":\"smoke\",\"totalCostUsd\":0,\"headSha\":\"${HEAD_SHA}\",\"branch\":\"mdt/smoke\",\"workspacePath\":null,\"events\":[{\"eventType\":\"message\",\"payload\":{\"type\":\"message\",\"role\":\"assistant\",\"text\":\"Smoke reviewer.\"}}],\"verdict\":{\"verdict\":\"pass\",\"commitSha\":\"${HEAD_SHA}\",\"details\":\"smoke\"}}")"
[[ "$(echo "$completed" | jq -r '.verdict.accepted // empty')" == "true" ]] || {
  echo "verdict was not accepted: $completed" >&2
  exit 1
}

if [ "$LIVE_CI" = "1" ]; then
  # The verdict triggers a CI read from GitHub for this commit. Wait until every
  # check run has concluded; a failed or skipped check keeps the gate closed.
  deadline=$((SECONDS + ${MDT_SMOKE_CI_WAIT:-480}))
  while :; do
    open="$(gate | jq '[.ciChecks[] | select(.conclusion == null or .conclusion == "" or .conclusion == "queued" or .conclusion == "in_progress" or .conclusion == "pending" or .conclusion == "waiting" or .conclusion == "requested")] | length')"
    if [ "$open" = "0" ]; then break; fi
    if [ "$SECONDS" -ge "$deadline" ]; then
      echo "CI on ${HEAD_SHA} did not conclude within ${MDT_SMOKE_CI_WAIT:-480}s: $(gate | jq -c '[.ciChecks[] | {name, conclusion, app: .app.slug}]')" >&2
      exit 1
    fi
    sleep 15
  done
fi

entered="$(post_issue stage:review)"
if ! echo "$entered" | grep -q review_entered; then
  echo "expected review_entered, got: $entered" >&2
  echo "gate: $(gate | jq -c '{gate, ciChecks: [.ciChecks[] | {name, conclusion, app: .app.slug}], verdict: (.verdict | if . then {verdict, commitSha, current} else null end)}')" >&2
  exit 1
fi

# The identity is gone afterwards: revoked by the operator, the reviewer cannot act again.
revoked_now="$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "${BASE}/api/v1/runners/${RUNNER_ID}" -H "$(operator)")"
[[ "$revoked_now" == "200" ]] || { echo "revoking the reviewer answered ${revoked_now}, expected 200" >&2; exit 1; }
revoked="$(curl -s -o /dev/null -w '%{http_code}' -X POST "${BASE}/api/v1/runners/heartbeat" \
  -H 'content-type: application/json' -H "$(reviewer)" -d '{}')"
[[ "$revoked" == "401" ]] || { echo "revoked reviewer still answered ${revoked}, expected 401" >&2; exit 1; }
archived="$(curl -s -o /dev/null -w '%{http_code}' -X POST "${BASE}/api/v1/work-items/${WORK}/archive" -H "$(operator)")"
[[ "$archived" == "200" ]] || { echo "archive answered ${archived}, expected 200" >&2; exit 1; }
RUNNER_ID=""

echo "ph1-gate-api-smoke-remote: ok (work item ${WORK}, commit ${HEAD_SHA:0:12}; card archived, reviewer revoked)"
