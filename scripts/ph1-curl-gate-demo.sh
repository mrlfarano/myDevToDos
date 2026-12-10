#!/usr/bin/env bash
# Gate behaviour on a local control plane: an item in Verify cannot enter Review
# without evidence. Needs the setup token the control plane was started with.
set -euo pipefail
BASE="${MDT_CONTROL_PLANE_URL:-http://127.0.0.1:8080}"
SETUP="${MDT_RUNNER_SETUP_TOKEN:-}"
if [ -z "$SETUP" ]; then
  echo "usage: MDT_RUNNER_SETUP_TOKEN=<token> [MDT_CONTROL_PLANE_URL=<url>] $0" >&2
  exit 2
fi
ID="${1:-$((9100 + RANDOM % 800))}"
AUTH="authorization: Bearer ${SETUP}"
labels() {
  if [ -n "$1" ]; then printf '["agent:delegate","%s"]' "$1"; else printf '["agent:delegate"]'; fi
}
body() { printf '{"host":"github","hostId":"%s","title":"Gate demo","body":"Criteria","labels":%s}' "$ID" "$(labels "$1")"; }
json() { curl -fsS -H 'content-type: application/json' -H "$AUTH" "$@"; }

json -X POST "${BASE%/}/api/v1/integrations/github/issues" -d "$(body stage:verify)" >/dev/null
echo "Move to Review without evidence:"
json -X POST "${BASE%/}/api/v1/integrations/github/issues" -d "$(body stage:review)" \
  | jq '{action: .result.action, missing: .item.gate.missing}'
echo "Anonymous ingest is refused:"
curl -sS -o /dev/null -w '%{http_code}\n' -X POST "${BASE%/}/api/v1/integrations/github/issues" \
  -H 'content-type: application/json' -d "$(body stage:verify)"
