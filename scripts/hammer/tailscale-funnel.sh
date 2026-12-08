#!/usr/bin/env bash
# Publish the control plane on Tailscale Funnel (public HTTPS) for GitHub App callbacks.
# Run on Hammer with Tailscale logged in; control plane should listen on PORT (default 9080).
set -euo pipefail
PORT="${PORT:-9080}"
FUNNEL_HOST="${MDT_FUNNEL_HOST:-hammer.tailf3701e.ts.net}"
PUBLIC="${MDT_PUBLIC_URL:-https://${FUNNEL_HOST}}"

if ! command -v tailscale >/dev/null 2>&1; then
  echo "tailscale not on PATH" >&2
  exit 1
fi

echo "Funnel local :${PORT} -> ${PUBLIC}"
tailscale funnel --bg "${PORT}"
tailscale funnel status
echo ""
echo "Set on Hammer .env: MDT_PUBLIC_URL=${PUBLIC}"
echo "GitHub App callback: ${PUBLIC%/}/github/app/callback"
echo "UI (internet): ${PUBLIC}/"