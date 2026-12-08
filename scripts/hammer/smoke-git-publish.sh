#!/usr/bin/env bash
# Hammer-only smoke: git worktree → push branch → draft PR → close (PAT/gh path, no Claude).
set -euo pipefail
HOST="${MDT_DEPLOY_HOST:-la@192.168.50.3}"
REPO="${GITHUB_OWNER:-mrlfarano}/${GITHUB_REPO:-myDevToDos}"

ssh "$HOST" "bash -lc $(printf '%q' "
set -euo pipefail
ROOT=\$HOME/dev/work-midnalabs/myDevToDos
cd \"\$ROOT\"
BR=mdt/hammer-smoke/\$(date +%s)
WT=\$(mktemp -d /tmp/mdt-wt-XXXX)
git worktree add -B \"\$BR\" \"\$WT\" HEAD
cd \"\$WT\"
MARKER=docs/hammer-smoke-marker.txt
echo smoke-\$(date +%s) >> \"\$MARKER\"
git add \"\$MARKER\"
git -c user.email=hammer-smoke@local -c user.name=hammer-smoke commit -m 'chore: hammer git publish smoke (auto cleanup)'
git push -u origin \"\$BR\"
PR_URL=\$(gh pr create --repo $REPO --draft --title 'chore: hammer smoke' --body 'Automated smoke; closes immediately.' --head \"\$BR\" --base main)
echo \"Created \$PR_URL\"
gh pr close \"\$PR_URL\" --repo $REPO --delete-branch
cd \"\$ROOT\"
git worktree remove --force \"\$WT\" 2>/dev/null || true
rm -rf \"\$WT\"
git fetch origin --prune
git pull --ff-only
echo hammer-smoke-git-publish: ok
")"