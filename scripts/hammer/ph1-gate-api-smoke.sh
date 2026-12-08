#!/usr/bin/env bash
# T1.15/T1.16 gate over live control plane on Hammer (no GitHub network).
set -euo pipefail
HOST="${MDT_DEPLOY_HOST:-la@192.168.50.3}"

ssh "$HOST" "bash -lc 'bash -s'" <<'REMOTE'
set -euo pipefail
ROOT="$HOME/dev/work-midnalabs/myDevToDos"
cd "$ROOT"
set -a
# shellcheck disable=SC1091
source "$ROOT/.env"
set +a
BASE="http://127.0.0.1:${PORT:-9080}"
HOST_ID="${HOST_ID:-$((9100 + RANDOM % 800))}"
WORK="github:${HOST_ID}"
HEAD_SHA="$(openssl rand -hex 20)"
REV_TOKEN="ph1-gate-smoke-${HOST_ID}"

json() { curl -fsS -H 'content-type: application/json' "$@"; }

json -X POST "${BASE}/api/v1/integrations/github/issues" \
  -d "{\"host\":\"github\",\"hostId\":\"${HOST_ID}\",\"title\":\"PH1 gate smoke\",\"body\":\"Criteria\",\"labels\":[\"agent:delegate\",\"stage:verify\"]}" >/dev/null

blocked="$(json -X POST "${BASE}/api/v1/integrations/github/issues" \
  -d "{\"host\":\"github\",\"hostId\":\"${HOST_ID}\",\"title\":\"PH1 gate smoke\",\"body\":\"Criteria\",\"labels\":[\"agent:delegate\",\"stage:review\"]}")"
echo "$blocked" | grep -q gate_blocked || {
  echo "expected gate_blocked, got: $blocked" >&2
  exit 1
}

sqlite3 "$SQLITE_PATH" <<SQL
INSERT INTO pull_requests (work_item_id, number, url, head_sha, branch, updated_at)
VALUES ('${WORK}', 900, 'https://github.com/example/pr/smoke', '${HEAD_SHA}', 'mdt/smoke', datetime('now'))
ON CONFLICT(work_item_id) DO UPDATE SET head_sha=excluded.head_sha, updated_at=datetime('now');
SQL

json -X POST "${BASE}/api/v1/gates/ci" \
  -d "{\"workItemId\":\"${WORK}\",\"headSha\":\"${HEAD_SHA}\",\"checks\":[{\"name\":\"verify\",\"conclusion\":\"success\",\"app\":{\"slug\":\"github-actions\"}}]}" >/dev/null

json -X POST "${BASE}/api/v1/runners/register" \
  -H "authorization: Bearer ${MDT_RUNNER_SETUP_TOKEN}" \
  -d "{\"name\":\"ph1-gate-smoke-rev\",\"token\":\"${REV_TOKEN}\",\"runnerRole\":\"reviewer\"}" >/dev/null

json -X POST "${BASE}/api/v1/verdicts" \
  -H "authorization: Bearer ${REV_TOKEN}" \
  -d "{\"workItemId\":\"${WORK}\",\"commitSha\":\"${HEAD_SHA}\",\"verdict\":\"pass\",\"details\":\"smoke\"}" >/dev/null

entered="$(json -X POST "${BASE}/api/v1/integrations/github/issues" \
  -d "{\"host\":\"github\",\"hostId\":\"${HOST_ID}\",\"title\":\"PH1 gate smoke\",\"body\":\"Criteria\",\"labels\":[\"agent:delegate\",\"stage:review\"]}")"
echo "$entered" | grep -q review_entered || {
  echo "expected review_entered, got: $entered" >&2
  exit 1
}

echo "ph1-gate-api-smoke: ok (work item ${WORK})"
REMOTE