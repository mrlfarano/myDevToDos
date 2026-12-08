#!/usr/bin/env bash
# Refresh Hammer gh CLI auth from this machine's `gh auth token` (never prints the token).
set -euo pipefail
HOST="${MDT_DEPLOY_HOST:-la@192.168.50.3}"
gh auth token | ssh "$HOST" 'bash -lc "read -r t; printf \"%s\\n\" \"\$t\" | gh auth login --with-token"'
ssh "$HOST" 'bash -lc "gh auth setup-git && gh auth status 2>&1 | head -5"'