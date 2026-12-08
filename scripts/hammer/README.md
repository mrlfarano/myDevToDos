# Deploy to Hammer

Host: `la@192.168.50.3` (macOS arm64, nvm Node 24).

## Deploy / update

Default **`MDT_DEPLOY_MODE=git`**: `git clone` / `git pull` on Hammer (required for `git worktree` + push). Use **`MDT_DEPLOY_MODE=rsync`** only for quick local experiments (no draft PR).

```bash
export MDT_DEPLOY_HOST=la@192.168.50.3   # optional
export MDT_DEPLOY_DEST=~/dev/work-midnalabs/myDevToDos
export MDT_DEPLOY_BRANCH=ph1/gate-experiment
./scripts/hammer/deploy.sh
./scripts/hammer/sync-gh-auth.sh   # copy gh token from your workstation; fixes invalid hammer gh login
```

After creating the GitHub App, put `GITHUB_APP_ID`, `GITHUB_APP_INSTALLATION_ID`, and `GITHUB_APP_PRIVATE_KEY` in a local file (one `KEY=value` per line, PEM as `\n` escapes) and run:

```bash
./scripts/hammer/merge-env-file.sh ./github-app.env
EXPECT_INSTALLATION_TOKEN=200 ./scripts/hammer/installation-token-smoke.sh
REQUIRE_GITHUB_APP=1 ./scripts/hammer/verify-stack.sh  # run verify-stack on host via ssh after merge
```

## Ports

- Control plane: **9080** (`PORT`)
- Runner: **9081** (`RUNNER_PORT`)
- `MDT_CONTROL_PLANE_URL=http://127.0.0.1:9080`

8080/8081 on Hammer are used by other services; do not switch back without freeing those ports.

## Gate smoke (T1.15/T1.16)

With control plane up on Hammer:

```bash
./scripts/hammer/ph1-gate-api-smoke.sh
```

Exercises `gate_blocked` → synthetic PR + CI + reviewer verdict → `review_entered` over HTTP (no Claude).

## Operations

```bash
ssh la@192.168.50.3
launchctl kickstart -k "gui/$(id -u)/com.mydevtodos.control-plane"
launchctl kickstart -k "gui/$(id -u)/com.mydevtodos.runner"
tail -f ~/dev/work-midnalabs/myDevToDos/logs/com.mydevtodos.control-plane.log
```

## Enable real runs (stub off)

1. SSH to Hammer and edit `~/dev/work-midnalabs/myDevToDos/.env`.
2. Set `MDT_RUNNER_STUB=0`, `GITHUB_OWNER`, `GITHUB_REPO`, and either `GITHUB_TOKEN` or `GITHUB_APP_*` (see repo root `.env.example` and `docs/github-app.md`).
3. Add `ANTHROPIC_API_KEY` to `.env` if Claude adapter should call the API.
4. Restart both LaunchAgents (commands above).
5. Open http://192.168.50.3:9080 and follow the [live dry run checklist](../../docs/PH1-gate-experiment-checklist.md#suggested-live-dry-run).

`gh` and `claude` are on Hammer’s login PATH; LaunchAgents use `bash -lc` so nvm and `~/.local/bin` load.

## Security

- `.env` is not rsynced; `MDT_RUNNER_SETUP_TOKEN` is generated once on first deploy.
- Do not commit Hammer’s `.env`.
