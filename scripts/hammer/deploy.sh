#!/usr/bin/env bash
# Deploy myDevToDos to Hammer (ssh alias hammer): git clone/pull + launchd.
set -euo pipefail
HOST="${MDT_DEPLOY_HOST:-hammer}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DEST="${MDT_DEPLOY_DEST:-~/dev/work-midnalabs/myDevToDos}"
BRANCH="${MDT_DEPLOY_BRANCH:-ph1/gate-experiment}"
REPO_URL="${MDT_DEPLOY_REPO:-https://github.com/mrlfarano/myDevToDos.git}"
MODE="${MDT_DEPLOY_MODE:-git}"

if [ "$MODE" = "rsync" ]; then
  echo "Rsync mode: $ROOT -> $HOST:$DEST"
  # Host state (environment files with secrets, the database, logs) is never synced
  # over or deleted: rsync --delete would remove it on the host.
  rsync -az --delete \
    --exclude node_modules \
    --exclude .git \
    --exclude data \
    --exclude logs \
    --exclude '.env' \
    --exclude '.env.*' \
    --exclude github-app.env \
    --exclude '*.pem' \
    "$ROOT/" "$HOST:$DEST/"
elif [ "$MODE" = "git" ]; then
  echo "Git mode: $REPO_URL ($BRANCH) -> $HOST:$DEST"
  ssh "$HOST" "bash -s" -- "$DEST" "$BRANCH" "$REPO_URL" <<'PREP'
set -euo pipefail
DEST="${1/#\~/$HOME}"
BRANCH="$2"
REPO_URL="$3"
PARENT="$(dirname "$DEST")"
mkdir -p "$PARENT"
if [ -d "$DEST" ] && [ ! -d "$DEST/.git" ]; then
  echo "Migrating non-git deploy at $DEST to git clone"
  # The clone is prepared beside the live directory and verified before anything of
  # the live directory moves. A failed clone leaves the deployment as it was.
  STAGE="$(mktemp -d "$PARENT/.mydevtodos-stage.XXXXXX")"
  git clone --branch "$BRANCH" -- "$REPO_URL" "$STAGE"
  git -C "$STAGE" rev-parse HEAD >/dev/null
  # The services stop before data/ is copied: database files copied under a writer
  # are not a consistent copy. They are loaded again by the deploy steps below.
  stop_service() {
    local label="$1" gone=0
    launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
    for _ in 1 2 3 4 5 6 7 8 9 10; do
      launchctl print "gui/$(id -u)/$label" >/dev/null 2>&1 || { gone=1; break; }
      sleep 1
    done
    [ "$gone" = 1 ] || { echo "warning: $label is still loaded after bootout" >&2; return 1; }
  }
  start_service() {
    # The service of the previous deployment, from its plist: loaded again when the
    # bootout above took it down, started afresh when it is still loaded.
    local label="$1" uid
    uid="$(id -u)"
    launchctl print "gui/$uid/$label" >/dev/null 2>&1 || \
      launchctl bootstrap "gui/$uid" "$HOME/Library/LaunchAgents/$label.plist" 2>/dev/null || true
    launchctl kickstart -k "gui/$uid/$label" 2>/dev/null || true
  }
  quiet=1
  stop_service com.mydevtodos.control-plane || quiet=0
  stop_service com.mydevtodos.runner || quiet=0
  if [ "$quiet" = 0 ]; then
    # A service that may still write data/: nothing is copied and nothing moves.
    start_service com.mydevtodos.control-plane
    start_service com.mydevtodos.runner
    rm -rf "$STAGE"
    echo "Deploy stopped: a service is still loaded, so data/ is not copied while it may write. Unload it (launchctl bootout gui/$(id -u)/com.mydevtodos.<service>) and run the deploy again." >&2
    exit 1
  fi
  for f in .env .env.runner github-app.env; do
    [ -f "$DEST/$f" ] && cp "$DEST/$f" "$STAGE/$f" && chmod 600 "$STAGE/$f"
  done
  for d in data logs; do
    [ -d "$DEST/$d" ] && mkdir -p "$STAGE/$d" && cp -R "$DEST/$d/." "$STAGE/$d/"
  done
  # Two renames in one directory: the old deployment is kept beside the new one, and
  # it is put back if the staged checkout cannot take its place.
  OLD="$DEST.backup-$(date +%Y%m%d%H%M%S)"
  mv "$DEST" "$OLD"
  if ! mv "$STAGE" "$DEST"; then
    mv "$OLD" "$DEST"
    echo "Deploy stopped: the staged checkout could not be moved into place; the previous deployment is unchanged and its services are stopped. Start them with the deploy script again." >&2
    exit 1
  fi
  echo "The previous directory is kept at $OLD. Remove it once the new checkout serves."
fi
if [ -d "$DEST/.git" ]; then
  cd "$DEST"
  git fetch origin
  git checkout "$BRANCH"
  if ! git pull --ff-only origin "$BRANCH"; then
    # Local commits or edits on the host are work somebody may need. They are kept;
    # the operator decides. MDT_DEPLOY_FORCE=1 discards them (tracked files only;
    # .env* and data/ are untracked and stay either way).
    if [ "${MDT_DEPLOY_FORCE:-0}" = "1" ]; then
      echo "MDT_DEPLOY_FORCE=1: resetting $DEST to origin/$BRANCH (local commits discarded)"
      git reset --hard "origin/$BRANCH"
      git clean -fdq -e .env -e '.env.*' -e github-app.env -e data -e logs
    else
      echo "$DEST has local commits that are not on origin/$BRANCH." >&2
      echo "Deploy stopped. Push or move them aside, or rerun with MDT_DEPLOY_FORCE=1." >&2
      git --no-pager log --oneline "origin/$BRANCH..HEAD" >&2 || true
      exit 1
    fi
  fi
elif [ ! -e "$DEST" ]; then
  git clone --branch "$BRANCH" -- "$REPO_URL" "$DEST"
else
  echo "Refusing to clone: $DEST exists but is not a git repo (remove it or use rsync mode)" >&2
  exit 1
fi
PREP
else
  echo "Unknown MDT_DEPLOY_MODE=$MODE (use git or rsync)" >&2
  exit 1
fi

echo "Building and installing launchd agents on $HOST"
ssh "$HOST" "bash -s" -- "$DEST" <<'REMOTE'
set -euo pipefail
DEST="${1/#\~/$HOME}"
cd "$DEST"
export NVM_DIR="$HOME/.nvm"
# shellcheck source=/dev/null
if [ -s "$NVM_DIR/nvm.sh" ]; then
  . "$NVM_DIR/nvm.sh"
  nvm use 24 2>/dev/null || nvm use default
elif [ -x /opt/homebrew/opt/node@24/bin/node ]; then
  export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
else
  echo "node not found: install nvm or brew install node@24" >&2
  exit 1
fi
npm ci
npm run build
mkdir -p "$DEST/data" "$DEST/logs"
if [ ! -f "$DEST/.env" ]; then
  TOKEN="$(openssl rand -hex 16)"
  IMPL_TOKEN="$(openssl rand -hex 16)"
  (umask 077; cat >"$DEST/.env") <<ENV
# Default 9080/9081 — Hammer often uses 8080 (python) and 8081 (llama-server)
PORT=9080
SQLITE_PATH=$DEST/data/mydevtodos.sqlite
STATIC_ROOT=$DEST/packages/web/dist
MDT_PIPELINE_PATH=$DEST/mydevtodos.yaml
MDT_RUNNER_SETUP_TOKEN=${TOKEN}
MDT_IMPLEMENTER_SETUP_TOKEN=${IMPL_TOKEN}
RUNNER_PORT=9081
MDT_CONTROL_PLANE_URL=http://127.0.0.1:9080
MDT_RUNNER_NAME=hammer-runner
MDT_RUNNER_ROLE=implementer
MDT_REPO_ROOT=$DEST
MDT_RUNNER_STUB=1
MDT_PUBLIC_URL=https://hammer-1.tailf3701e.ts.net
GITHUB_OWNER=mrlfarano
GITHUB_REPO=myDevToDos
ENV
  echo "Wrote $DEST/.env (saved MDT_RUNNER_SETUP_TOKEN and MDT_IMPLEMENTER_SETUP_TOKEN there)"
elif ! grep -q '^MDT_IMPLEMENTER_SETUP_TOKEN=' "$DEST/.env"; then
  # A host set up before the two secrets were split: the implementer runner gets its
  # own registration secret, and the operator token stays on the control plane.
  IMPL_TOKEN="$(openssl rand -hex 16)"
  (umask 077; printf '\n# Added by scripts/hammer/deploy.sh: the implementer runner registers with this, not with the operator token.\nMDT_IMPLEMENTER_SETUP_TOKEN=%s\n' "$IMPL_TOKEN" >>"$DEST/.env")
  echo "Added MDT_IMPLEMENTER_SETUP_TOKEN to $DEST/.env (registration secret of the implementer runner)"
fi
# .env holds the runner setup token and the App private key: readable by the owner only.
chmod 600 "$DEST/.env"
# The runner process gets its own file with an allowlist of variables (no App key, no
# operator token, only the setup token of its role); the render stops the deploy when
# the implementer secret is missing.
"$DEST/scripts/hammer/render-runner-env.sh"
# shellcheck disable=SC1091
set -a && source "$DEST/.env" && set +a
LAUNCH_DIR="$HOME/Library/LaunchAgents"
mkdir -p "$LAUNCH_DIR" "$DEST/logs"
UID_="$(id -u)"
for label in com.mydevtodos.control-plane com.mydevtodos.runner com.mydevtodos.funnel; do
  launchctl bootout "gui/$UID_/$label" 2>/dev/null || true
done
# bootout returns before the service is gone; a bootstrap in that moment fails with
# "Input/output error" and leaves the host without the service (seen Dec 9, 2026).
wait_unloaded() {
  for _ in $(seq 1 20); do
    launchctl print "gui/$UID_/$1" >/dev/null 2>&1 || return 0
    sleep 0.5
  done
  echo "warning: $1 is still loaded after bootout" >&2
}
write_plist() {
  local label=$1
  local program=$2
  local envfile="${3:-.env}"
  local outfile="$LAUNCH_DIR/$label.plist"
  cat >"$outfile" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>WorkingDirectory</key><string>$DEST</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>-lc</string>
    <string>export NVM_DIR="$HOME/.nvm"; if [ -s "\$NVM_DIR/nvm.sh" ]; then . "\$NVM_DIR/nvm.sh"; nvm use 24 2>/dev/null || nvm use default; elif [ -x /opt/homebrew/opt/node@24/bin/node ]; then export PATH="/opt/homebrew/opt/node@24/bin:\$PATH"; fi; set -a; source "$DEST/$envfile"; set +a; exec $program</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$DEST/logs/${label}.log</string>
  <key>StandardErrorPath</key><string>$DEST/logs/${label}.err.log</string>
</dict>
</plist>
PLIST
  wait_unloaded "$label"
  loaded=0
  for attempt in 1 2 3 4 5; do
    if launchctl bootstrap "gui/$UID_" "$outfile" 2>/dev/null; then loaded=1; break; fi
    echo "bootstrap of $label failed (attempt $attempt); retrying" >&2
    sleep 2
  done
  if [ "$loaded" != "1" ]; then
    echo "Deploy stopped: could not load $label. Start it by hand: launchctl bootstrap gui/$UID_ $outfile" >&2
    exit 1
  fi
  launchctl enable "gui/$UID_/$label"
  launchctl kickstart -k "gui/$UID_/$label"
}
write_plist com.mydevtodos.control-plane "node $DEST/packages/control-plane/dist/server.js"
write_plist com.mydevtodos.runner "node $DEST/packages/runner/dist/runner.js" .env.runner
FUNNEL_PLIST="$LAUNCH_DIR/com.mydevtodos.funnel.plist"
cat >"$FUNNEL_PLIST" <<FUNPLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.mydevtodos.funnel</string>
  <key>WorkingDirectory</key><string>$DEST</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>-lc</string>
    <string>sleep 10; export NVM_DIR="$HOME/.nvm"; if [ -s "\$NVM_DIR/nvm.sh" ]; then . "\$NVM_DIR/nvm.sh"; elif [ -x /opt/homebrew/opt/node@24/bin/node ]; then export PATH="/opt/homebrew/opt/node@24/bin:\$PATH"; fi; set -a; source "$DEST/.env"; set +a; exec "$DEST/scripts/hammer/tailscale-funnel.sh"</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$DEST/logs/com.mydevtodos.funnel.log</string>
  <key>StandardErrorPath</key><string>$DEST/logs/com.mydevtodos.funnel.err.log</string>
</dict>
</plist>
FUNPLIST
wait_unloaded com.mydevtodos.funnel
funnel_loaded=0
for attempt in 1 2 3 4 5; do
  if launchctl bootstrap "gui/$UID_" "$FUNNEL_PLIST" 2>/dev/null; then funnel_loaded=1; break; fi
  sleep 2
done
if [ "$funnel_loaded" = "1" ]; then
  launchctl enable "gui/$UID_/com.mydevtodos.funnel"
  launchctl kickstart "gui/$UID_/com.mydevtodos.funnel" 2>/dev/null || true
else
  # Tailscale keeps serving a Funnel that was started before; only the refresh is missing.
  echo "warning: could not load com.mydevtodos.funnel; run scripts/hammer/tailscale-funnel.sh on the host" >&2
fi
sleep 3
CP_PORT="${PORT:-9080}"
RN_PORT="${RUNNER_PORT:-9081}"
curl -fsS "http://127.0.0.1:${CP_PORT}/health"
echo ""
curl -fsS "http://127.0.0.1:${RN_PORT}/health"
echo ""
PUBLIC="${MDT_PUBLIC_URL:-https://hammer-1.tailf3701e.ts.net}"
echo "UI (Tailscale Funnel): ${PUBLIC}/  (LaunchAgent com.mydevtodos.funnel)"
echo "Tailnet: http://hammer-1:${CP_PORT}  (ssh hammer)"
REMOTE