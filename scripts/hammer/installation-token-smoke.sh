#!/usr/bin/env bash
# T1.8: the GitHub App check on the deployed control plane.
# POST /api/v1/github/app-check with the operator token: 503 until the App environment
# is set, 200 once an installation token can be minted (the token itself is never
# returned by this route and nothing is written to disk).
# EXPECT_INSTALLATION_TOKEN=503 (default) or 200.
set -euo pipefail
HOST="${MDT_DEPLOY_HOST:-hammer}"
EXPECT="${EXPECT_INSTALLATION_TOKEN:-503}"

ssh "$HOST" "bash -lc 'bash -s'" <<REMOTE
set -euo pipefail
ROOT="\$HOME/dev/work-midnalabs/myDevToDos"
set -a
# shellcheck disable=SC1091
source "\$ROOT/.env"
set +a
BASE="http://127.0.0.1:\${PORT:-9080}"
BODY=\$(curl -sS -w '\n%{http_code}' -X POST "\${BASE}/api/v1/github/app-check" \
  -H "authorization: Bearer \${MDT_RUNNER_SETUP_TOKEN}")
CODE=\$(printf '%s' "\$BODY" | tail -n1)
TEXT=\$(printf '%s' "\$BODY" | head -n1)
if [ "\$CODE" != "${EXPECT}" ]; then
  echo "expected HTTP ${EXPECT}, got \$CODE: \$TEXT" >&2
  exit 1
fi
if [ "${EXPECT}" = "503" ] && printf '%s' "\$TEXT" | grep -q github_app_not_configured; then
  echo "installation-token-smoke: ok (503 github_app_not_configured)"
elif [ "${EXPECT}" = "200" ] && printf '%s' "\$TEXT" | grep -q '"expiresAt"'; then
  echo "installation-token-smoke: ok (200 installation token minted for the check, value not returned)"
else
  echo "unexpected body for ${EXPECT}: \$TEXT" >&2
  exit 1
fi
REMOTE
