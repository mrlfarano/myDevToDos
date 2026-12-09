#!/usr/bin/env bash
# Merge key=value lines from a local file into Hammer .env (values never printed),
# then refresh .env.runner (the allowlisted copy the runner process reads) and restart.
# The file is streamed to the host over ssh: no copy of it is written on either side.
# Usage: ./scripts/hammer/merge-env-file.sh /path/to/github-app.env
set -euo pipefail
if [ $# -lt 1 ]; then
  echo "usage: $0 <env-file>" >&2
  exit 1
fi
FILE="$1"
HOST="${MDT_DEPLOY_HOST:-hammer}"
read -r -d '' SCRIPT <<'REMOTE' || :
set -euo pipefail
# The file can hold the App private key: nothing it lands in is world-readable.
umask 077
ROOT="$HOME/dev/work-midnalabs/myDevToDos"
DEST="$ROOT/.env"
touch "$DEST"
while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    ''|'#'*) continue ;;
  esac
  key="${line%%=*}"
  grep -v "^${key}=" "$DEST" >"$DEST.tmp" || true
  mv "$DEST.tmp" "$DEST"
  printf '%s\n' "$line" >>"$DEST"
done
chmod 600 "$DEST"
"$ROOT/scripts/hammer/render-runner-env.sh" >/dev/null
launchctl kickstart -k "gui/$(id -u)/com.mydevtodos.control-plane" 2>/dev/null || true
launchctl kickstart -k "gui/$(id -u)/com.mydevtodos.runner" 2>/dev/null || true
echo merge-env-file: ok
REMOTE
# The script travels as one quoted argument of the remote login shell; the file is stdin.
printf -v quoted '%q' "$SCRIPT"
ssh "$HOST" "bash -lc $quoted" < "$FILE"
