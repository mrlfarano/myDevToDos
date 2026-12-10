#!/usr/bin/env bash
# T1.15 acceptance 1 and 2 against a running control plane, with a simulated reviewer
# runner: an item may only leave Verify with CI success and an independent verdict for
# the same commit, and operator routes refuse callers without the setup token.
#
# Needs:   MDT_CONTROL_PLANE_URL, MDT_RUNNER_SETUP_TOKEN, MDT_REVIEWER_SETUP_TOKEN
# Optional: MDT_SMOKE_LIVE_CI=1
#   With a GitHub App the control plane reads CI itself and refuses caller-supplied
#   checks, and it reads CI only for a pull request of the served repository. The smoke
#   then uses that repository's smoke fixture: a draft pull request from the branch
#   smoke/ph1-gate that is never merged (MDT_SMOKE_PR=<number> selects another one).
#   It is found with gh, which must be signed in. MDT_SMOKE_CI_WAIT seconds (480).
#
# Everything the smoke creates carries an id of its own (smoke-<random>): it never
# touches a card of the board, and it can only claim the review it queued itself.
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
# Always fresh, never taken from the environment: the id of a real card is never this
# one, and the smoke only ever touches a card it created itself (CREATED below).
HOST_ID="smoke-$(openssl rand -hex 8)"
[[ "$HOST_ID" =~ ^smoke-[0-9a-f]{16}$ ]] || {
  echo "HOST_ID must be smoke-<16 hex digits> (a card the smoke creates); got '$HOST_ID'" >&2
  exit 2
}
WORK="github:${HOST_ID}"
CREATED=0
REV_TOKEN="$(openssl rand -hex 32)"
RUNNER_ID=""
# Without live CI the seeded pull request points outside the served repository: the
# control plane publishes gate checks only for its own pull requests, so a smoke
# never leaves a check run on a real commit.
HEAD_SHA="$(openssl rand -hex 20)"
PR_NUMBER=900
PR_URL="https://github.com/example/pull/900"
PR_BRANCH="mdt/smoke"
if [ "$LIVE_CI" = "1" ]; then
  # gh is looked up in the places a non-interactive shell does not always have.
  command -v gh >/dev/null 2>&1 || PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
  command -v gh >/dev/null 2>&1 || {
    echo "MDT_SMOKE_LIVE_CI=1 needs the GitHub CLI (gh), signed in to the repository's account." >&2
    exit 2
  }
  # The fixture lives in the served repository, and only there: gh is told which.
  [ -n "${GITHUB_OWNER:-}" ] && [ -n "${GITHUB_REPO:-}" ] || {
    echo "MDT_SMOKE_LIVE_CI=1 needs GITHUB_OWNER and GITHUB_REPO (the served repository, where the fixture lives)." >&2
    exit 2
  }
  gh_repo=(--repo "${GITHUB_OWNER}/${GITHUB_REPO}")
  PR_NUMBER="${MDT_SMOKE_PR:-$(gh "${gh_repo[@]}" pr list --head smoke/ph1-gate --state open \
    --json number --jq '.[0].number')}"
  [[ "$PR_NUMBER" =~ ^[0-9]+$ ]] || {
    echo "MDT_SMOKE_LIVE_CI=1 needs the smoke fixture: an open draft pull request from smoke/ph1-gate, or MDT_SMOKE_PR=<number>. Found: '${PR_NUMBER}'" >&2
    exit 2
  }
  pull_request="$(gh "${gh_repo[@]}" pr view "$PR_NUMBER" \
    --json number,url,headRefOid,headRefName,baseRefName,isDraft,state,isCrossRepository,headRepositoryOwner,headRepository)"
  # Whatever number was given, the smoke runs against the fixture only: an open draft
  # pull request from smoke/ph1-gate in the served repository, which is never merged.
  # The base repository of the pull request is not enough: a fork can carry a branch
  # of the same name, so the head must be in the served repository too.
  [[ "$(echo "$pull_request" | jq -r .state)" == "OPEN" && \
     "$(echo "$pull_request" | jq -r .isDraft)" == "true" && \
     "$(echo "$pull_request" | jq -r .isCrossRepository)" == "false" && \
     "$(echo "$pull_request" | jq -r .headRepositoryOwner.login)" == "${GITHUB_OWNER}" && \
     "$(echo "$pull_request" | jq -r .headRepository.name)" == "${GITHUB_REPO}" && \
     "$(echo "$pull_request" | jq -r .headRefName)" == "smoke/ph1-gate" && \
     "$(echo "$pull_request" | jq -r .url)" == "https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/pull/${PR_NUMBER}" ]] || {
    echo "Pull request #$PR_NUMBER is not the smoke fixture (an open draft from smoke/ph1-gate in ${GITHUB_OWNER}/${GITHUB_REPO})." >&2
    exit 2
  }
  HEAD_SHA="$(echo "$pull_request" | jq -r .headRefOid)"
  PR_URL="$(echo "$pull_request" | jq -r .url)"
  PR_BRANCH="$(echo "$pull_request" | jq -r .headRefName)"
fi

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
  # Best effort: the card the smoke created (only once the seed succeeded) leaves the
  # board, and the reviewer identity it registered stops working.
  if [ "$CREATED" = 1 ]; then
    curl -s -o /dev/null -X POST "${BASE}/api/v1/work-items/${WORK}/archive" -H "$(operator)" || true
  fi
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

# Seed the pull request row that an implementer run would have created (T1.8). From
# here on the card exists and is the smoke's to clean up.
json -X POST "${BASE}/api/v1/smoke/pull-request" -H "$(operator)" \
  -d "{\"workItemId\":\"${WORK}\",\"number\":${PR_NUMBER},\"url\":\"${PR_URL}\",\"headSha\":\"${HEAD_SHA}\",\"branch\":\"${PR_BRANCH}\",\"base\":\"main\"}" >/dev/null
CREATED=1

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
    -d "{\"workItemId\":\"${WORK}\",\"headSha\":\"${HEAD_SHA}\",\"checks\":[{\"name\":\"verify\",\"conclusion\":\"success\",\"app\":{\"slug\":\"github-actions\"}}],\"suitesCompleted\":true}")"
  if [ "$code" = "409" ]; then
    echo "ph1-gate-api-smoke-remote: this control plane reads CI from GitHub (GitHub App configured)." >&2
    echo "Rerun with MDT_SMOKE_LIVE_CI=1 from a checkout whose HEAD has CI." >&2
    exit 3
  fi
  [[ "$code" == "200" ]] || { echo "gates/ci answered ${code}, expected 200" >&2; exit 1; }
fi

# A reviewer runner with its own credential claims the reviewer run queued for Verify,
# asking for this item's work only, and delivers its verdict with the run result
# (T1.16), bound to the candidate commit and to the criteria the run was given.
RUNNER_ID="$(json -X POST "${BASE}/api/v1/runners/register" -H "$(reviewer_setup)" \
  -d "{\"name\":\"ph1-gate-smoke-rev-${HOST_ID}\",\"token\":\"${REV_TOKEN}\",\"runnerRole\":\"reviewer\"}" | jq -r .runnerId)"
assignment="$(json -X POST "${BASE}/api/v1/runners/heartbeat" -H "$(reviewer)" \
  -d "{\"workItemId\":\"${WORK}\"}")"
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
  -d "{\"status\":\"succeeded\",\"sessionId\":\"smoke\",\"totalCostUsd\":0,\"headSha\":\"${HEAD_SHA}\",\"branch\":\"${PR_BRANCH}\",\"workspacePath\":null,\"events\":[{\"eventType\":\"message\",\"payload\":{\"type\":\"message\",\"role\":\"assistant\",\"text\":\"Smoke reviewer.\"}}],\"verdict\":{\"verdict\":\"pass\",\"commitSha\":\"${HEAD_SHA}\",\"details\":\"smoke\",\"criteriaSha256\":\"$(echo "$assignment" | jq -r .assignment.criteriaSha256)\"}}")"
[[ "$(echo "$completed" | jq -r '.verdict.accepted // empty')" == "true" ]] || {
  echo "verdict was not accepted: $completed" >&2
  exit 1
}

if [ "$LIVE_CI" = "1" ]; then
  # The verdict triggers a CI read from GitHub for this commit. Wait until the gate
  # counts CI as a success: every check run concluded and GitHub Actions finished.
  # A check that concluded with anything but success ends the wait at once.
  deadline=$((SECONDS + ${MDT_SMOKE_CI_WAIT:-480}))
  while :; do
    view="$(gate)"
    failed="$(echo "$view" | jq '[.ciChecks[] | select(.conclusion != null and .conclusion != "" and .conclusion != "success")] | length')"
    if [ "$failed" != "0" ]; then
      echo "CI on ${HEAD_SHA} has a check that did not succeed: $(echo "$view" | jq -c '[.ciChecks[] | {name, conclusion, app: .app.slug}]')" >&2
      exit 1
    fi
    if ! echo "$view" | jq -e '.gate.missing | index("ci_success")' >/dev/null; then break; fi
    if [ "$SECONDS" -ge "$deadline" ]; then
      echo "CI on ${HEAD_SHA} is not a success within ${MDT_SMOKE_CI_WAIT:-480}s: $(echo "$view" | jq -c '{missing: .gate.missing, ciChecks: [.ciChecks[] | {name, conclusion, app: .app.slug}]}')" >&2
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
