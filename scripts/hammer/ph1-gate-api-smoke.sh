#!/usr/bin/env bash
# T1.15/T1.16 gate flow on Hammer's control plane, run over SSH from this machine.
# Sources the deploy .env on the host (setup tokens, PORT) and runs the remote smoke there.
set -euo pipefail
HOST="${MDT_DEPLOY_HOST:-hammer}"
# The checkout on the host is $HOME/dev/work-midnalabs/myDevToDos (see the remote block).

ssh "$HOST" "bash -lc 'bash -s'" <<'REMOTE'
set -euo pipefail
ROOT="$HOME/dev/work-midnalabs/myDevToDos"
cd "$ROOT"
set -a
# shellcheck disable=SC1091
source "$ROOT/.env"
set +a
: "${MDT_RUNNER_SETUP_TOKEN:?MDT_RUNNER_SETUP_TOKEN missing in $ROOT/.env}"
: "${MDT_REVIEWER_SETUP_TOKEN:?MDT_REVIEWER_SETUP_TOKEN missing in $ROOT/.env}"
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
# With a GitHub App configured, the control plane reads CI from GitHub itself and
# only for a pull request of the served repository, so the smoke uses the
# repository's smoke fixture pull request (branch smoke/ph1-gate). gh must be
# signed in on the host.
if [ -n "${GITHUB_APP_ID:-}" ]; then
  export MDT_SMOKE_LIVE_CI=1
fi
export MDT_REPO_ROOT="${MDT_REPO_ROOT:-$ROOT}"
MDT_CONTROL_PLANE_URL="http://127.0.0.1:${PORT:-9080}" bash scripts/ph1-gate-api-smoke-remote.sh
REMOTE
