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

## Registering the App

Two routes end with the same environment: by hand in the GitHub settings, or through the manifest flow (a form posted to GitHub). The callback URL is `{MDT_PUBLIC_URL}/github/app/callback` (Hammer: `https://hammer-1.tailf3701e.ts.net`; local: `MDT_PUBLIC_URL=http://localhost:8080`).

### By hand (how the dogfood App was set up on Dec 9, 2026)

1. Open <https://github.com/settings/apps/new>. Name (unique on GitHub), homepage URL, redirect URI `{MDT_PUBLIC_URL}/github/app/callback`. Webhook: leave Active off. Repository permissions: Contents read and write, Pull requests read and write, Checks read and write, Issues read (the issue sync reads the board's issues with an App token; Metadata becomes read-only by itself). Events: none while the webhook is inactive, because PH1 reads check runs through the REST API. Install on this account only.
2. App settings, Credentials: **Generate a private key**. GitHub downloads the `.pem` once and never shows it again. Keep it out of logs and chat: put it into the control plane `.env` as `GITHUB_APP_PRIVATE_KEY` (newlines written as `\n`) and delete the download.
3. Install App on the repository: **Only select repositories**.
4. GitHub then shows `https://github.com/settings/installations/<installation id>`; that number is `GITHUB_APP_INSTALLATION_ID`.
5. Merge into the control plane `.env` ([`scripts/hammer/merge-env-file.sh`](../scripts/hammer/merge-env-file.sh) on Hammer), restart, then `EXPECT_INSTALLATION_TOKEN=200 scripts/hammer/installation-token-smoke.sh`.

Checked on Dec 9, 2026:

- `GET /app` with an App JWT (JWT: `createAppJwt` in `packages/core/src/github-app.ts`) lists `permissions`; the dogfood App shows `{"checks":"write","contents":"write","metadata":"read","pull_requests":"write"}`.
- The webhook stays inactive: PH1 reads check runs through the REST API and the control plane has no receiver for `/github/webhooks` until T5.4.
- Installation tokens start with `ghs_`, lasted one hour and had 383 characters. GitHub's settings page announced a longer stateless format (about 520 characters), so the code assumes neither a length nor an alphabet (`redactSecrets`).
- `GET /app/installations/{id}/repositories` answers 404 for a JWT; it takes an installation token. The `permissions` object on repository answers shows `false` for everything even when the App can write, so test a write (draft pull request, check run) instead of reading it.

### What one installation token may do (since Dec 9, 2026)

Each token is asked for only what its caller needs (`TOKEN_PERMISSIONS` in `packages/core/src/github-app.ts`). GitHub narrows it further to the permissions the App has, and to the repository named by `GITHUB_REPO` on the control plane; without that variable the control plane issues no token at all (a token without a repository would reach every repository of the installation).

| Caller | Permissions asked |
| --- | --- |
| Issue sync (`POST /api/v1/integrations/github/sync`) | Issues read |
| A runner executing a reviewer run | Contents read, Pull requests read |
| A runner executing an implementer run | Contents write, Pull requests write |
| The control plane (gate check, CI and pull request reads) | Checks write, Contents read, Pull requests read |
| `scripts/check-github-app-smoke.mjs` and the Hammer `installation-token-smoke.sh` (a read of the served repository) | Contents read |

An App created before this change has no Issues permission. Add **Issues: Read-only** under App settings → Repository permissions before using the App for the issue sync: the dogfood App `mydevtodos` (App ID 6124975) was created without it. The manifest asks for it from the start.

### Manifest flow (one hour)

[`scripts/github-app-manifest.json`](../scripts/github-app-manifest.json) is the starter manifest. [`scripts/setup-github-app.sh`](../scripts/setup-github-app.sh) puts your control plane URL into it and writes an HTML page that posts the manifest to GitHub.

1. Run `./scripts/setup-github-app.sh` (Hammer: `MDT_PUBLIC_URL=https://hammer-1.tailf3701e.ts.net MDT_CONTROL_PLANE_URL=http://127.0.0.1:9080`; `MDT_RUNNER_SETUP_TOKEN` from the `.env` is needed for the state step), open the printed file in a browser signed in to the owning account and choose **Create GitHub App**. GitHub redirects to `{MDT_PUBLIC_URL}/github/app/callback?code=…&state=…`. Start Funnel on Hammer with [`scripts/hammer/tailscale-funnel.sh`](../scripts/hammer/tailscale-funnel.sh) first. The script records the page's `state` on the control plane (`POST /api/v1/github/app-setup/state`, operator token, one use, one hour) and says so; without `MDT_CONTROL_PLANE_URL` it warns that the callback will refuse the redirect.
2. Convert within one hour: `./scripts/convert-github-app-manifest.sh <code>` writes `github-app.env` (mode 0600, not committed). With `MDT_GITHUB_APP_AUTO_CONVERT=1` and `MDT_REPO_ROOT` set, the callback runs it, but only when the returned `state` matches the recorded one.
3. Install the app on the dogfood repository and set `GITHUB_APP_INSTALLATION_ID` in that file.
4. Merge onto the control plane: `./scripts/hammer/merge-env-file.sh ./github-app.env` (Hammer) or `./scripts/apply-github-app-env-coolify.sh ./github-app.env` plus Coolify `manage_env`, then restart or redeploy.
5. Verify: `MDT_DEPLOY_HOST=hammer EXPECT_INSTALLATION_TOKEN=200 scripts/hammer/installation-token-smoke.sh`, or `npm run verify:ph1:live` against the public URL (its app-check step expects 200 once the App is configured).

What GitHub required on Dec 9, 2026:

- A link `https://github.com/settings/apps/new?manifest=…` opens an **empty** form. Only a POST with a `manifest` form field prefills it, which is why the script writes a page instead of printing a link.
- `hook_attributes.url` is required even with `active: false`.
- The page written by the script reached the Create GitHub App form with the name filled in; the step stopped only because the name `myDevToDos` was already registered.
- Documented keys: `redirect_url` (after registration), `callback_urls` array and `setup_url` (after installation). After the install GitHub redirects to `setup_url` with `installation_id`; the callback route answers 400 for that request today, so copy the ID from the page URL.

The callback checks `state` since Dec 9, 2026 (`docs/threat-model.md`, T16): a missing, unknown, expired or replayed state is answered with 400 and no conversion runs. Without auto-convert the callback only prints the code and the command.

If the manifest expires, run the script again.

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