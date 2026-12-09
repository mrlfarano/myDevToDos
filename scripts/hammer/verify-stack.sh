#!/usr/bin/env bash
set -euo pipefail
HOST="${MDT_DEPLOY_HOST:-la@192.168.50.3}"

ssh "$HOST" "bash -lc 'bash -s'" <<'REMOTE'
set -euo pipefail
ROOT="$HOME/dev/work-midnalabs/myDevToDos"
ENV="$ROOT/.env"
set -a
# shellcheck disable=SC1090
source "$ENV"
set +a
CP="${PORT:-9080}"
RN="${RUNNER_PORT:-9081}"
curl -fsS "http://127.0.0.1:${CP}/health"
echo
curl -fsS "http://127.0.0.1:${RN}/health"
echo
test -d "$ROOT/.git"
echo git:ok
gh auth status 2>&1 | head -3 || true
cd "$ROOT"
export NVM_DIR="$HOME/.nvm"
# Same node lookup as deploy.sh: nvm when installed, otherwise Homebrew's node@24.
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # shellcheck source=/dev/null
  . "$NVM_DIR/nvm.sh"
  nvm use 24 2>/dev/null || nvm use default
elif [ -x /opt/homebrew/opt/node@24/bin/node ]; then
  export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
else
  echo "node not found: install nvm or brew install node@24" >&2
  exit 1
fi
node "$ROOT/scripts/check-github-app-smoke.mjs"
echo hammer-verify-stack: ok
REMOTE