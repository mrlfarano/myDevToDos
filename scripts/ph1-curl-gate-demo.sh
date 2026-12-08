#!/usr/bin/env bash
# Demonstrate T1.15 Verify gate over HTTP (control plane must be up; npm run build first).
set -euo pipefail
BASE="${MDT_CONTROL_PLANE_URL:-http://127.0.0.1:8080}"
HOST_ID="${1:-9001}"

json() { curl -sS -H 'content-type: application/json' "$@"; }

echo "=== ingest verify stage #${HOST_ID} ==="
json -X POST "${BASE}/api/v1/integrations/github/issues" \
  -d "{\"host\":\"github\",\"hostId\":\"${HOST_ID}\",\"title\":\"Gate demo\",\"body\":\"Acceptance criteria\",\"labels\":[\"agent:delegate\",\"stage:verify\"]}"

echo
echo "=== try review without evidence (expect gate_blocked) ==="
json -X POST "${BASE}/api/v1/integrations/github/issues" \
  -d "{\"host\":\"github\",\"hostId\":\"${HOST_ID}\",\"title\":\"Gate demo\",\"body\":\"Acceptance criteria\",\"labels\":[\"agent:delegate\",\"stage:review\"]}" | jq .

echo
echo "=== register reviewer + supply evidence (manual DB steps replaced by API) ==="
echo "Use: POST /api/v1/gates/ci, POST /api/v1/verdicts (see docs/PH1-gate-experiment-checklist.md)"