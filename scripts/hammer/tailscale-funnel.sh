#!/usr/bin/env bash
# Publish the control plane on Tailscale Funnel (public HTTPS) for GitHub App callbacks.
# Run on Hammer (macOS) with Tailscale logged in and Funnel allowed for your tailnet.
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

echo "Funnel https://${FUNNEL_HOST}/ -> 127.0.0.1:${PORT}"
tailscale funnel --bg "${PORT}"
tailscale funnel status
echo ""
echo "MDT_PUBLIC_URL=${PUBLIC}"
echo "GitHub App callback: ${PUBLIC}/github/app/callback"
echo "Verify (any network): curl -fsS ${PUBLIC}/health"
echo ""
echo "Then: MDT_PUBLIC_URL=${PUBLIC} ./scripts/setup-github-app.sh"