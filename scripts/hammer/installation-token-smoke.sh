#!/usr/bin/env bash
# T1.8: POST /api/v1/github/installation-token with runner auth (503 until App env is set).
set -euo pipefail
HOST="${MDT_DEPLOY_HOST:-la@192.168.50.3}"
EXPECT="${EXPECT_INSTALLATION_TOKEN:-503}"

ssh "$HOST" "bash -lc 'bash -s'" <<REMOTE
set -euo pipefail
ROOT="\$HOME/dev/work-midnalabs/myDevToDos"
set -a
# shellcheck disable=SC1091
source "\$ROOT/.env"
set +a
BASE="http://127.0.0.1:\${PORT:-9080}"
RUN_TOKEN="installation-smoke-\$(date +%s)"
curl -fsS -X POST "\${BASE}/api/v1/runners/register" \
  -H "authorization: Bearer \${MDT_RUNNER_SETUP_TOKEN}" \
  -H 'content-type: application/json' \
  -d "{\"name\":\"installation-smoke\",\"token\":\"\${RUN_TOKEN}\"}" >/dev/null
CODE=\$(curl -sS -o /tmp/mdt-inst.json -w '%{http_code}' -X POST "\${BASE}/api/v1/github/installation-token" \
  -H "authorization: Bearer \${RUN_TOKEN}")
BODY=\$(cat /tmp/mdt-inst.json)
if [ "\$CODE" != "${EXPECT}" ]; then
  echo "expected HTTP ${EXPECT}, got \$CODE: \$BODY" >&2
  exit 1
fi
if [ "${EXPECT}" = "503" ] && echo "\$BODY" | grep -q github_app_not_configured; then
  echo "installation-token-smoke: ok (503 github_app_not_configured)"
elif [ "${EXPECT}" = "200" ] && echo "\$BODY" | grep -q '"token"'; then
  echo "installation-token-smoke: ok (200 token minted, value redacted)"
else
  echo "unexpected body for ${EXPECT}: \$BODY" >&2
  exit 1
fi
REMOTE