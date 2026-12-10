#!/usr/bin/env bash
# T1.8 PAT/gh path: worktree → push branch → draft PR → close (no Hammer SSH required).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="${GITHUB_OWNER:-mrlfarano}/${GITHUB_REPO:-myDevToDos}"
BASE_BRANCH="${PH1_SMOKE_BASE_BRANCH:-ph1/gate-experiment}"
cd "$ROOT"
git fetch origin "$BASE_BRANCH" --quiet
BR="mdt/ph1-smoke-$(date +%s)"
WT="$(mktemp -d)"
cleanup() {
  cd "$ROOT"
  git worktree remove --force "$WT" 2>/dev/null || true
  rm -rf "$WT"
  git branch -D "$BR" 2>/dev/null || true
}
trap cleanup EXIT
git worktree add -B "$BR" "$WT" "origin/$BASE_BRANCH"
cd "$WT"
MARKER="docs/ph1-smoke-marker.txt"
echo "smoke-$(date +%s)" >>"$MARKER"
git add "$MARKER"
git -c user.email=ph1-smoke@local -c user.name=ph1-smoke commit -m 'chore(ph1): git publish smoke marker'
git push -u origin "$BR"
PR_URL="$(gh pr create --repo "$REPO" --draft --title 'chore(ph1): smoke draft PR' \
  --body 'Automated PH1 T1.8 PAT smoke; closed immediately.' --head "$BR" --base "$BASE_BRANCH")"
echo "Created $PR_URL"
gh pr close "$PR_URL" --repo "$REPO" --delete-branch
echo "ph1-git-publish-smoke: ok"