#!/usr/bin/env bash
# Merge key=value lines from a local file into Hammer .env (values never printed).
# Usage: ./scripts/hammer/merge-env-file.sh /path/to/github-app.env
set -euo pipefail
if [ $# -lt 1 ]; then
  echo "usage: $0 <env-file>" >&2
  exit 1
fi
FILE="$1"
HOST="${MDT_DEPLOY_HOST:-la@192.168.50.3}"
# scp copies the local file mode, so keep the local file 0600
scp "$FILE" "$HOST:/tmp/mdt-merge.env"
ssh "$HOST" "bash -lc 'bash -s'" <<'REMOTE'
set -euo pipefail
# The file can hold the App private key: nothing world-readable, also not the temporary copy.
umask 077
DEST="$HOME/dev/work-midnalabs/myDevToDos/.env"
touch "$DEST"
while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    ''|'#'*) continue ;;
  esac
  key="${line%%=*}"
  grep -v "^${key}=" "$DEST" >"$DEST.tmp" || true
  mv "$DEST.tmp" "$DEST"
  echo "$line" >>"$DEST"
done < /tmp/mdt-merge.env
rm -f /tmp/mdt-merge.env
chmod 600 "$DEST"
launchctl kickstart -k "gui/$(id -u)/com.mydevtodos.control-plane" 2>/dev/null || true
launchctl kickstart -k "gui/$(id -u)/com.mydevtodos.runner" 2>/dev/null || true
echo merge-env-file: ok
REMOTE