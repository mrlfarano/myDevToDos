#!/usr/bin/env bash
# Print one authorized_keys line for the deploy machine (run on Hammer after paste).
set -euo pipefail
PUB="${1:-$HOME/.ssh/id_ed25519.pub}"
if [ ! -f "$PUB" ]; then
  echo "missing $PUB" >&2
  exit 1
fi
echo "Paste on Hammer (as la):"
echo "  mkdir -p ~/.ssh && chmod 700 ~/.ssh"
echo "  echo '$(cat "$PUB")' >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys"