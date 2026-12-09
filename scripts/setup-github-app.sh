#!/usr/bin/env bash
# Write the registration page for the myDevToDos GitHub App (manifest flow) and print the steps.
# GitHub prefills "Create GitHub App" only from a POST to https://github.com/settings/apps/new
# with a `manifest` form field. A link with ?manifest=… opens an empty form (checked Dec 9, 2026),
# so this script writes an HTML page that submits the manifest. Requires: node.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MANIFEST="$ROOT/scripts/github-app-manifest.json"
REPO="${GITHUB_OWNER:-mrlfarano}/${GITHUB_REPO:-myDevToDos}"
# Hammer dogfood defaults to Tailscale Funnel (HTTPS); override for local/docker.
BASE="${MDT_PUBLIC_URL:-${MDT_HAMMER_PUBLIC_URL:-https://hammer-1.tailf3701e.ts.net}}"
BASE="${BASE%/}"
CALLBACK="${BASE}/github/app/callback"
WEBHOOK="${BASE}/github/webhooks"
OUT="${MDT_SETUP_PAGE:-${TMPDIR:-/tmp}/mydevtodos-github-app-setup.html}"
export MANIFEST CALLBACK WEBHOOK OUT

# A random value GitHub returns unchanged on the redirect; the callback only converts a
# registration whose state it has on record (POST /api/v1/github/app-setup/state, one use, one hour).
STATE="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(16).toString("hex"))')"
export STATE

node <<'NODE'
const fs = require("fs");
const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const m = JSON.parse(fs.readFileSync(process.env.MANIFEST, "utf8"));
m.redirect_url = process.env.CALLBACK;
m.callback_urls = [process.env.CALLBACK];
m.setup_url = process.env.CALLBACK;
// GitHub rejects a manifest whose webhook object has no url; the webhook stays inactive.
m.hook_attributes = { url: process.env.WEBHOOK, active: false };
const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Register the myDevToDos GitHub App</title>
</head>
<body>
  <h1>Register the myDevToDos GitHub App</h1>
  <p>This page sends the myDevToDos App manifest to GitHub. GitHub shows the form filled in; review it and choose <strong>Create GitHub App</strong>.</p>
  <form method="post" action="https://github.com/settings/apps/new">
    <input type="hidden" name="manifest" value="${esc(JSON.stringify(m))}" />
    <input type="hidden" name="state" value="${esc(process.env.STATE)}" />
    <p><button type="submit">Create GitHub App</button></p>
  </form>
  <p>Redirect after registration: <code>${esc(process.env.CALLBACK)}</code></p>
</body>
</html>
`;
fs.writeFileSync(process.env.OUT, html, { mode: 0o600 });
NODE

# Record the state on the control plane so the callback accepts this registration.
if [ -n "${MDT_CONTROL_PLANE_URL:-}" ] && [ -n "${MDT_RUNNER_SETUP_TOKEN:-}" ]; then
  curl -fsS -X POST "${MDT_CONTROL_PLANE_URL%/}/api/v1/github/app-setup/state" \
    -H "authorization: Bearer ${MDT_RUNNER_SETUP_TOKEN}" \
    -H 'content-type: application/json' \
    -d "{\"state\":\"${STATE}\"}" >/dev/null \
    || { echo "Could not record the state on ${MDT_CONTROL_PLANE_URL}; the callback will refuse it." >&2; exit 1; }
  echo "State recorded on ${MDT_CONTROL_PLANE_URL} (one use, expires in one hour)."
else
  echo "State NOT recorded: run this with MDT_CONTROL_PLANE_URL and MDT_RUNNER_SETUP_TOKEN set," >&2
  echo "or the callback refuses the redirect. Without them, turn MDT_GITHUB_APP_AUTO_CONVERT off" >&2
  echo "and convert the code by hand (step 2)." >&2
fi

echo "Repository: $REPO"
echo "Control plane callback base: $BASE"
echo ""
echo "1. Open this file in a browser that is signed in to the GitHub account that will own the App:"
echo "   $OUT"
echo "   It posts the manifest to GitHub. App names are unique on GitHub: if the name is taken,"
echo "   choose another name on the form."
echo ""
echo "   Hammer: MDT_PUBLIC_URL=https://hammer-1.tailf3701e.ts.net MDT_CONTROL_PLANE_URL=http://127.0.0.1:9080 $0"
echo "   Local/docker:   MDT_PUBLIC_URL=http://localhost:8080 $0"
echo ""
echo "2. GitHub redirects to ${CALLBACK}?code=…&state=… within one hour. A control plane with"
echo "   MDT_GITHUB_APP_AUTO_CONVERT=1 converts it when the state was recorded above and writes github-app.env."
echo "   Without it: ./scripts/convert-github-app-manifest.sh <code>   (file mode 0600, not committed)"
echo ""
echo "3. Install the App on $REPO (Install App, Only select repositories)."
echo "   The page you land on is https://github.com/settings/installations/<installation id>."
echo ""
echo "4. Set GITHUB_APP_INSTALLATION_ID in github-app.env. The file then holds:"
echo "   GITHUB_APP_ID=<app id>"
echo "   GITHUB_APP_INSTALLATION_ID=<installation id>"
echo "   GITHUB_APP_PRIVATE_KEY=\"-----BEGIN RSA PRIVATE KEY-----\\n...\\n-----END RSA PRIVATE KEY-----\""
echo "   GITHUB_OWNER=${GITHUB_OWNER:-mrlfarano}"
echo "   GITHUB_REPO=${GITHUB_REPO:-myDevToDos}"
echo ""
echo "5. Merge it into the control plane .env (scripts/hammer/merge-env-file.sh, or your own method), restart,"
echo "   then run EXPECT_INSTALLATION_TOKEN=200 scripts/hammer/installation-token-smoke.sh"
echo "   Runners fetch per-run tokens with POST /api/v1/github/installation-token."
echo "   Gate publish (mydevtodos/gates) requires App credentials on the control plane."
