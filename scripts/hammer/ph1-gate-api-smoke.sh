#!/usr/bin/env bash
# T1.15/T1.16 gate flow on Hammer's control plane, run over SSH from this machine.
# Sources the deploy .env on the host (setup tokens, PORT) and runs the remote smoke there.
set -euo pipefail
HOST="${MDT_DEPLOY_HOST:-hammer}"
ROOT="$HOME/dev/work-midnalabs/myDevToDos"

ssh "$HOST" "bash -lc 'bash -s'" <<REMOTE
set -euo pipefail
cd "$ROOT"
set -a
# shellcheck disable=SC1091
source "$ROOT/.env"
set +a
: "\${MDT_RUNNER_SETUP_TOKEN:?MDT_RUNNER_SETUP_TOKEN missing in \$ROOT/.env}"
: "\${MDT_REVIEWER_SETUP_TOKEN:?MDT_REVIEWER_SETUP_TOKEN missing in \$ROOT/.env}"
MDT_CONTROL_PLANE_URL="http://127.0.0.1:\${PORT:-9080}" bash scripts/ph1-gate-api-smoke-remote.sh
REMOTE
