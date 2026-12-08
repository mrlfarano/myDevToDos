#!/usr/bin/env bash
set -euo pipefail
HOST="${MDT_DEPLOY_HOST:-la@192.168.50.3}"

ssh "$HOST" "bash -lc $(printf '%q' "
set -euo pipefail
ROOT=\$HOME/dev/work-midnalabs/myDevToDos
ENV=\"\$ROOT/.env\"
set -a
# shellcheck disable=SC1090
source \"\$ENV\"
set +a
CP=\"\${PORT:-9080}\"
RN=\"\${RUNNER_PORT:-9081}\"
curl -fsS \"http://127.0.0.1:\${CP}/health\" | head -c 120
echo
curl -fsS \"http://127.0.0.1:\${RN}/health\" | head -c 120
echo
test -d \"\$ROOT/.git\" && echo git:ok || (echo git:missing >&2; exit 1)
gh auth status 2>&1 | head -3
cd \"\$ROOT\"
export NVM_DIR=\"\$HOME/.nvm\"
. \"\$NVM_DIR/nvm.sh\"
nvm use 24 >/dev/null 2>&1 || nvm use default >/dev/null 2>&1
node scripts/check-github-app-smoke.mjs
echo hammer-verify-stack: ok
")"