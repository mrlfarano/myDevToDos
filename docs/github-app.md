# GitHub App (T1.8 / T1.15)

PH1 uses a **GitHub App** for:

- Per-run **installation tokens** (runner calls `POST /api/v1/github/installation-token`; tokens are redacted in run logs via `redactSecrets` on the runner and `redactEventPayload` in `finishRun`).
- Draft pull requests via REST (`createDraftPullRequest` in `@mydevtodos/core`).
- Publishing the required check **`mydevtodos/gates`** on the candidate commit.

## Environment

Set on the control plane (see [`.env.example`](../.env.example)):

- `GITHUB_APP_ID`
- `GITHUB_APP_PRIVATE_KEY` (PEM; newlines as `\n` in env)
- `GITHUB_APP_INSTALLATION_ID`
- `GITHUB_OWNER` / `GITHUB_REPO`

## Manifest flow (one hour)

Starter manifest: [`scripts/github-app-manifest.json`](../scripts/github-app-manifest.json). [`scripts/setup-github-app.sh`](../scripts/setup-github-app.sh) embeds your control plane URL (default `https://hammer.tailf3701e.ts.net` for Tailscale Funnel dogfood; local/docker: `MDT_PUBLIC_URL=http://localhost:8080`). Start Funnel on Hammer with [`scripts/hammer/tailscale-funnel.sh`](../scripts/hammer/tailscale-funnel.sh). Callback: `/github/app/callback`.

1. Run `./scripts/setup-github-app.sh` and open the manifest URL in a browser. GitHub redirects to `{MDT_PUBLIC_URL}/github/app/callback?code=…` (Funnel must be public for Hammer; for bootstrap only you may use `MDT_PUBLIC_URL=http://127.0.0.1:8080` with a local control plane).
2. Convert within one hour: `./scripts/convert-github-app-manifest.sh <code>` → writes `github-app.env` (not committed).
3. Install the app on the dogfood repository; set `GITHUB_APP_INSTALLATION_ID` in that file.
4. Merge onto the control plane: `./scripts/hammer/merge-env-file.sh ./github-app.env` (Hammer) or `./scripts/apply-github-app-env-coolify.sh ./github-app.env` + Coolify `manage_env`, then restart/redeploy.
5. On Hammer with `gh` on PATH, set `MDT_GITHUB_APP_AUTO_CONVERT=1` and `MDT_REPO_ROOT` to the clone path so `/github/app/callback` runs `convert-github-app-manifest.sh` automatically.
6. Verify: `EXPECT_INSTALLATION_TOKEN=200 npm run verify:ph1:live` (or Hammer `installation-token-smoke.sh`).

If the manifest expires, regenerate and reinstall; document the retry in your runbook.

## Check runs read path (T1.8 acceptance #2)

CI sync calls `GET /repos/{owner}/{repo}/commits/{ref}/check-runs` via `listCommitCheckRuns` (`packages/core/src/github-app.ts`). Parsed checks are filtered by `evaluateCiChecks` (GitHub Actions producer, skip `skipped`/`neutral`) and stored per head commit in `gate_ci_cache.checks_json`. The web card and `GET /api/v1/work-items` expose each check **name** and **conclusion** (T1.8 acceptance #2). Automated contract tests: `packages/core/src/github-app-api.test.ts`. On Dec 8, 2026, the response shape was spot-checked on `mrlfarano/myDevToDos` `main` with `gh api` (user token).

Gate **publish** uses `POST /repos/{owner}/{repo}/check-runs` with name `mydevtodos/gates` (`packages/core/src/github-check.ts`; test: `github-check.test.ts`). Requires App credentials.

## PAT fallback smoke

With `gh auth login`, run `npm run smoke:github-checks` to call the same `listCommitCheckRuns` path as the control plane (uses `gh auth token` when `GITHUB_TOKEN` is unset). On pull request heads you should see a **`verify`** check from GitHub Actions once [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) is on the default branch.

## Smoke

After `npm run build` and setting `GITHUB_APP_*`:

```bash
npm run smoke:github-app
REQUIRE_GITHUB_APP=1 npm run smoke:github-app   # fails when env missing
```

On Hammer: `./scripts/hammer/verify-stack.sh` (health, git, gh auth, App smoke).

## Fallback without App

When App env vars are unset, the runner falls back to `gh` and `GITHUB_TOKEN` for push/PR. Gate check publishing is skipped until the App is configured. Helper: [`scripts/setup-github-app.sh`](../scripts/setup-github-app.sh).