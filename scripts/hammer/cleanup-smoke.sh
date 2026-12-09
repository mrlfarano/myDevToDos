#!/usr/bin/env bash
# Removes what earlier smoke runs left on a deployed control plane: runner identities
# with predictable names (they stay registered forever otherwise) and the cards named
# "PH1 gate smoke" on the public board. Idempotent; prints what it changed.
#
# Runs on the host through ssh, like the other scripts here. Operator token from .env.
set -euo pipefail
HOST="${MDT_DEPLOY_HOST:-hammer}"

ssh "$HOST" "bash -lc 'bash -s'" <<REMOTE
set -euo pipefail
ROOT="\$HOME/dev/work-midnalabs/myDevToDos"
set -a
# shellcheck disable=SC1091
source "\$ROOT/.env"
set +a
BASE="http://127.0.0.1:\${PORT:-9080}"
AUTH="authorization: Bearer \${MDT_RUNNER_SETUP_TOKEN}"

revoked=0
for id in \$(curl -fsS "\${BASE}/api/v1/runners" -H "\$AUTH" | jq -r '.runners[] | select(.revoked == false) | select(.name | test("^(ph1-gate-smoke-rev|verify-ph1-live|installation-smoke)")) | .id'); do
  curl -s -o /dev/null -X DELETE "\${BASE}/api/v1/runners/\${id}" -H "\$AUTH"
  revoked=\$((revoked + 1))
done

archived=0
for id in \$(curl -fsS "\${BASE}/api/v1/work-items" | jq -r '.items[] | select(.title == "PH1 gate smoke") | .id'); do
  curl -s -o /dev/null -X POST "\${BASE}/api/v1/work-items/\${id}/archive" -H "\$AUTH"
  archived=\$((archived + 1))
done
echo "cleanup-smoke: ok (revoked \$revoked smoke runner(s), archived \$archived smoke card(s))"
REMOTE
