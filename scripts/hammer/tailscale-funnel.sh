#!/usr/bin/env bash
# Publish the control plane on Tailscale with HTTPS for GitHub App callbacks.
# Run on Hammer (macOS) with Tailscale logged in.
#
# MDT_PUBLIC_MODE=funnel  (default) reachable from the internet through Tailscale Funnel
# MDT_PUBLIC_MODE=tailnet            reachable only from this tailnet (tailscale serve)
# The host name is the same for both; only who can reach it changes.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
if [ -f "$ROOT/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT/.env"
  set +a
fi
PORT="${PORT:-9080}"
FUNNEL_HOST="${MDT_FUNNEL_HOST:-hammer-1.tailf3701e.ts.net}"
PUBLIC="${MDT_PUBLIC_URL:-https://${FUNNEL_HOST}}"
PUBLIC="${PUBLIC%/}"
MODE="${MDT_PUBLIC_MODE:-funnel}"
case "$MODE" in
  funnel|tailnet) ;;
  *)
    echo "MDT_PUBLIC_MODE must be funnel or tailnet, got: $MODE" >&2
    exit 2
    ;;
esac

if ! command -v tailscale >/dev/null 2>&1; then
  for candidate in /opt/homebrew/bin/tailscale /Applications/Tailscale.app/Contents/MacOS/Tailscale; do
    if [ -x "$candidate" ]; then
      export PATH="$(dirname "$candidate"):$PATH"
      break
    fi
  done
fi
if ! command -v tailscale >/dev/null 2>&1; then
  echo "tailscale not on PATH (brew install tailscale and tailscale up on Hammer)" >&2
  exit 1
fi

if ! curl -fsS "http://127.0.0.1:${PORT}/health" >/dev/null; then
  echo "control plane not healthy on 127.0.0.1:${PORT} — start com.mydevtodos.control-plane first" >&2
  exit 1
fi

echo "https://${FUNNEL_HOST}/ -> 127.0.0.1:${PORT} (${MODE})"
if [ "$MODE" = "funnel" ]; then
  tailscale funnel --bg "${PORT}"
else
  # Serve and Funnel share one configuration; resetting removes the public listener.
  tailscale funnel reset >/dev/null 2>&1 || true
  tailscale serve --bg "${PORT}"
fi
tailscale funnel status
echo ""
echo "MDT_PUBLIC_URL=${PUBLIC}"
echo "GitHub App callback: ${PUBLIC}/github/app/callback"
if [ "$MODE" = "funnel" ]; then
  echo "Verify (any network): curl -fsS ${PUBLIC}/health"
else
  echo "Verify (from a device on the tailnet): curl -fsS ${PUBLIC}/health"
fi
echo ""
echo "Then: MDT_PUBLIC_URL=${PUBLIC} MDT_CONTROL_PLANE_URL=http://127.0.0.1:${PORT} ./scripts/setup-github-app.sh"