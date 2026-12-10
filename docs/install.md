# Install (skeleton)

This document describes the **current** developer and Docker install. The under-15-minute production install (T6.1a) is not finished yet.

## Docker Compose (recommended for trying the stack)

```bash
git clone https://github.com/mrlfarano/myDevToDos.git
cd myDevToDos
export MDT_RUNNER_SETUP_TOKEN="$(openssl rand -hex 16)"        # operator secret; no default
export MDT_IMPLEMENTER_SETUP_TOKEN="$(openssl rand -hex 16)"    # runner registration; no default
docker compose up --build
```

Neither secret has a default: Compose refuses to start without both (an `.env` file beside `docker-compose.yml` works too). `MDT_RUNNER_SETUP_TOKEN` authorizes operator routes and reaches the control plane only. `MDT_IMPLEMENTER_SETUP_TOKEN` lets an implementer runner register and reaches the runner only: an agent with shell access on the runner's host could read its parent's environment, so it never holds the operator secret. The `images` job in CI checks the resolved Compose file for exactly that. Both ports are published on `127.0.0.1` only.

| Service | URL |
| --- | --- |
| Web UI + API | http://localhost:8080 |
| Control plane health | http://localhost:8080/health |
| Runner health | http://localhost:8081/health |

The stack starts with `MDT_RUNNER_STUB=1`: the runner completes runs without an agent runtime. CI runs the same stack and checks that a queued Build run is claimed and completed ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml), job `images`).

Data persists in the `mdt-data` Docker volume (`SQLITE_PATH=/data/mydevtodos.sqlite`).

## From source

Requirements: Node.js 22.19+.

```bash
npm ci
npm run build
MDT_RUNNER_SETUP_TOKEN=dev-setup-token \
MDT_IMPLEMENTER_SETUP_TOKEN=dev-implementer-setup-token npm run dev   # your own values outside a throwaway checkout
```

Without `MDT_RUNNER_SETUP_TOKEN` the control plane answers 503 on operator routes. `npm run dev` starts the runner through `scripts/dev-runner.mjs`, which removes `MDT_RUNNER_SETUP_TOKEN` (and the enrollment secret of the other role) from the runner's environment and stops with a message when the runner's own secret is unset: `MDT_IMPLEMENTER_SETUP_TOKEN` for the implementer it starts by default, `MDT_REVIEWER_SETUP_TOKEN` with `MDT_RUNNER_ROLE=reviewer`. The runner of the documented launcher never holds the operator secret, the GitHub App signing key or the board credential (`MDT_BOARD_TOKEN`), and not the credentials the GitHub CLI and git read from the environment (`GH_TOKEN`, `GITHUB_TOKEN`, `GITHUB_ENTERPRISE_TOKEN`, `GH_ENTERPRISE_TOKEN`) unless `MDT_PUBLISH_MODE=gh` names this user's gh as the publisher. (A runner started by hand falls back to `MDT_RUNNER_SETUP_TOKEN` for registration when `MDT_IMPLEMENTER_SETUP_TOKEN` is unset: the rule for a checkout that predates the split; Compose, the Hammer scripts and this launcher do not use it.)

In another terminal:

```bash
node packages/cli/dist/cli.js health
```

Simulate a GitHub issue entering **Build**. Operator routes need the control plane's `MDT_RUNNER_SETUP_TOKEN`; without one configured they answer 503 and nothing can create a run:

```bash
TOKEN=dev-setup-token   # the value npm run dev was started with
curl -sS -X POST http://127.0.0.1:8080/api/v1/integrations/github/issues \
  -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"host":"github","hostId":"1","title":"Demo","body":"Do the thing","labels":["agent:delegate"]}'
curl -sS -X POST http://127.0.0.1:8080/api/v1/integrations/github/issues \
  -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"host":"github","hostId":"1","title":"Demo","body":"Do the thing","labels":["agent:delegate","stage:build"]}'
curl -sS http://127.0.0.1:8080/api/v1/runs | jq .   # read-only routes stay public
```

With `MDT_IMPLEMENTER_SETUP_TOKEN` matching on control plane and runner, the local runner claims queued runs. CI is part of the gate: without `MDT_REQUIRED_CI_CHECKS` a candidate never passes it, so a local run with synthetic CI (`POST /api/v1/gates/ci`) needs the names, for example `MDT_REQUIRED_CI_CHECKS=ci`, and its report must say `"suitesCompleted": true` next to the check runs (check runs alone are never a success). Set `MDT_RUNNER_STUB=1` to complete runs without calling Claude Code. Otherwise the runner uses the Claude adapter in a git worktree with prepared configuration and a filtered environment, and (when `GITHUB_OWNER` / `GITHUB_REPO` are set) opens a draft PR with an installation token issued for that run. `MDT_PUBLISH_MODE=gh` on the runner publishes with the signed-in `gh` instead: the operator's explicit choice, never the fallback of a refused token.

Register a **reviewer** runner with `MDT_RUNNER_ROLE=reviewer` and `MDT_REVIEWER_SETUP_TOKEN` on both sides (T1.16). Reviewers never receive the implementer's setup token: a reviewer verdict can open the Verify gate, so it must come from a separately registered runner. A reviewer run checks the candidate commit out read-only, receives only the issue criteria and the diff, and ends with one line `VERDICT: PASS` or `VERDICT: FAIL`; a reply without that line leaves the gate closed. Configure the GitHub App per [`docs/github-app.md`](github-app.md) for per-run installation tokens and `mydevtodos/gates` checks. Helper: `./scripts/setup-github-app.sh`.

After `npm run build`, verify the Verify gate locally with `npm run smoke:gate` (T1.15/T1.16 path without GitHub). Bundle: `npm run verify:ph1`. With the API running, `./scripts/ph1-curl-gate-demo.sh` shows a blocked move to Review. For live CI sync, the dogfood workflow job is named **`verify`** (`.github/workflows/ci.yml`); matrix jobs show as `verify (22)` / `verify (24)` on GitHub — the gate normalizes those names when evaluating CI.

### What a runner may do, and what an operator can undo

- A registered runner receives an installation token only while it is executing a run (`POST /api/v1/github/installation-token` answers 403 `no_active_run` otherwise). Each token is asked for only what the run needs and for the served repository only: Contents and Pull requests read for a reviewer, write for an implementer ([`docs/github-app.md`](github-app.md#what-one-installation-token-may-do-since-dec-9-2026)). Within that scope the runner acts as the App until the token expires (one hour). The control plane alone publishes gate checks.
- A runner that restarts with its saved `MDT_RUNNER_TOKEN` resumes its identity. The same token or name with another role is refused (409 `role_mismatch`); a revoked token stays refused (403 `runner_revoked`).
- Operator routes, all with the control plane's `MDT_RUNNER_SETUP_TOKEN`: `GET /api/v1/runners` (list), `DELETE /api/v1/runners/:runnerId` (revoke; its running runs fail with `runner_revoked`), `POST /api/v1/work-items/:workItemId/archive` (removes a card from the board and from dispatch; the ledger keeps it), `POST /api/v1/github/app-check` (503 `github_app_not_configured`, or 200 with `expiresAt` once the App can mint a token; never returns a token).
- On Hammer the runner process reads `.env.runner`, written by [`scripts/hammer/render-runner-env.sh`](../scripts/hammer/render-runner-env.sh) from `.env` during each deploy: the runner's own settings, the repository, the model key and the one setup token matching its role. The GitHub App private key, the App installation ID and the other role's token stay with the control plane.

## Hammer (macOS, bare metal)

Host **Hammer** (`ssh hammer`, macOS) runs the stack without Docker via LaunchAgents. Control plane listens on **9080** (9081 runner) because 8080/8081 are often taken locally. **Tailscale Funnel** publishes HTTPS at **https://hammer-1.tailf3701e.ts.net** for the UI and GitHub App OAuth (run [`scripts/hammer/tailscale-funnel.sh`](../scripts/hammer/tailscale-funnel.sh) on Hammer after deploy).

```bash
./scripts/hammer/deploy.sh
```

Git-clones to `~/dev/work-midnalabs/myDevToDos`, builds with nvm Node 24, creates `.env` (includes `MDT_PUBLIC_URL=https://hammer-1.tailf3701e.ts.net`), and loads LaunchAgents. See [`scripts/hammer/README.md`](../scripts/hammer/README.md).

| URL | Purpose |
| --- | --- |
| https://hammer-1.tailf3701e.ts.net | Web UI + API (Funnel; `MDT_PUBLIC_MODE=tailnet` in `scripts/hammer/tailscale-funnel.sh` restricts it to the tailnet) |
| https://hammer-1.tailf3701e.ts.net/github/app/callback | GitHub App redirect |
| http://127.0.0.1:9080/health | Control plane (on host) |
| http://127.0.0.1:9081/health | Runner (on host) |

GitHub App setup: `MDT_PUBLIC_URL=https://hammer-1.tailf3701e.ts.net MDT_CONTROL_PLANE_URL=http://127.0.0.1:9080 ./scripts/setup-github-app.sh` (records the manifest `state` on the control plane so the callback accepts it). For PH1 live dry run (T1.8), configure `GITHUB_APP_*` or PAT, `MDT_RUNNER_STUB=0`, and Claude auth per [`docs/github-app.md`](github-app.md).

## Environment variables

| Variable | Component | Default |
| --- | --- | --- |
| `SQLITE_PATH` | control-plane | `./data/mydevtodos.sqlite` |
| `PORT` | control-plane | `8080` |
| `STATIC_ROOT` | control-plane | `packages/web/dist` (relative to cwd) |
| `MDT_CONTROL_PLANE_URL` | runner, CLI | `http://127.0.0.1:8080` |
| `RUNNER_PORT` | runner | `8081` |
| `MDT_HEARTBEAT_MS` | runner | `5000` |
| `MDT_RUNNER_SETUP_TOKEN` | control plane | none; operator routes fail closed without it. Keep it off runner hosts |
| `MDT_IMPLEMENTER_SETUP_TOKEN` | control plane, implementer runner | none; implementer registration accepts the operator token only while this is unset (Compose and the Hammer scripts always set it) |
| `MDT_REVIEWER_SETUP_TOKEN` | control plane, reviewer runner | none; reviewers cannot register without it |
| `MDT_PUBLISH_MODE` | implementer runner | `app` (an installation token per run); `gh` publishes with the signed-in `gh` and git credentials of the runner's user |
| `MDT_DEV_OPEN_REGISTRATION` | control plane | unset; `1` allows implementer registration without a token (development only) |
| `MDT_RUNNER_LEASE_MS` | control plane | `90000`; a run whose runner misses it is marked failed |
| `MDT_CI_SYNC_INTERVAL_MS` | control plane | `60000`; how often (ms) CI is re-read from GitHub for items in Verify or Review; `0` turns it off. Each pass also reads the pull request head from GitHub: a new head sends the item back to Verify and queues a new reviewer run |
| `MDT_REQUIRED_CI_CHECKS` | control plane | exact names of the checks that must all succeed, comma-separated (`.env.example` names this repository's three). Unset: CI is never a success, so nothing leaves Verify. A missing name is pending; a skipped, neutral or failed one is a failure; success needs every GitHub Actions suite completed and successful; a cached success counts for `MDT_CI_MAX_AGE_MS` (15 minutes) only, and only under the list that is required now: after a restart with another list (or none), earlier successes wait for the next read |
| `MDT_CI_MAX_AGE_MS` | control plane | `900000`; a cached CI success older than this does not count until GitHub confirms the head again |
| `MDT_LEASE_SWEEP_INTERVAL_MS` | control plane | `30000`; how often (ms) runs whose runner stopped sending the lease heartbeat are marked failed (`runner_lost`); `0` turns it off |
| `MDT_BOARD_TOKEN` | control plane | unset; when set, the read routes (`/api/v1/work-items`, `/api/v1/runs`, `/api/v1/runs/:id/events`, the gate view) need `authorization: Bearer <token>`. The web UI sends no token yet |
| `MDT_RUNNER_OUTBOX` | runner | temp directory; run results that could not be delivered wait here, one directory per runner name and control plane address, and are sent before the next claim. Results the control plane refused, or reported as already finished, stay under `refused/` for a person |
| `MDT_PR_BASE` | runner | `main`; base branch of the draft pull request |
| `MDT_MAX_BUDGET_USD` | runner, adapters | `2` per agent process |
| `MDT_IMPLEMENTER_MAX_TURNS` / `MDT_REVIEWER_MAX_TURNS` | runner | `8` / `16` |
| `MDT_RUNNER_HEALTH_URL` | CLI | `http://127.0.0.1:8081/health` |
| `MDT_PUBLIC_URL` | GitHub App manifest | `https://hammer-1.tailf3701e.ts.net` (Hammer Funnel) |

Commits only a run worktree's history remembered (made and reset by the agent, made on a detached checkout) are kept as recovery refs before a worktree is removed: `git for-each-ref refs/mdt-recovery/` in the repository lists them, each `refs/mdt-recovery/<run id>/<n>` holds one commit, and the run's event `recovery.refs` names them. They are the agent's work as much as a kept worktree; delete them when nobody needs them.

Upgrading from a checkout before Dec 9, 2026: the outbox directory of a runner changed from `<outbox>/<name>` to `<outbox>/<name>-<hash>`, the hash of the runner name and the control plane address. Results still waiting in the old directory are not picked up by the new runner: move each file into the new directory (the runner prints its path when it starts) and it is sent before the next claim, or read it by hand (each file holds `runId` and the `body` of the result).
