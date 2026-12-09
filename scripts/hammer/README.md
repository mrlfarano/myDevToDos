# Deploy to Hammer

SSH: `hammer` (`la@hammer`, the tailnet name; macOS arm64, nvm Node 24).  
**Public UI / GitHub App:** [https://hammer-1.tailf3701e.ts.net](https://hammer-1.tailf3701e.ts.net) via **Tailscale Funnel** → local control plane **:9080**.

## Tailscale Funnel (required for GitHub App)

GitHub App manifest callbacks must be reachable on the public internet (HTTPS). **`./scripts/hammer/deploy.sh`** installs LaunchAgent **`com.mydevtodos.funnel`**, which runs [`tailscale-funnel.sh`](tailscale-funnel.sh) after login (waits for control-plane health, then `tailscale funnel --bg`).

Manual:

```bash
cd ~/dev/work-midnalabs/myDevToDos
./scripts/hammer/tailscale-funnel.sh
tail -f logs/com.mydevtodos.funnel.log
```

Set in `.env`: `MDT_PUBLIC_URL=https://hammer-1.tailf3701e.ts.net` (added on first deploy).

Register the app from your workstation:

```bash
MDT_PUBLIC_URL=https://hammer-1.tailf3701e.ts.net ./scripts/setup-github-app.sh
```

The script writes an HTML page that posts the App manifest to GitHub; open the printed file in a browser signed in to the owning account, then follow [`docs/github-app.md`](../../docs/github-app.md#manifest-flow-one-hour).

## Deploy / update

Run the scripts from your workstation with `MDT_DEPLOY_HOST=hammer` (the tailnet name; the LAN address does not answer from every network). Deploying never copies or resets host state: `.env`, `.env.runner`, `github-app.env`, `data/` and `logs/` stay, and a checkout with unpushed commits stops the deploy (`MDT_DEPLOY_FORCE=1` resets tracked files).

Each deploy writes `.env.runner` with [`render-runner-env.sh`](render-runner-env.sh): what the runner process needs (its identity and limits, the repository, the model key, the one setup token matching its role) and nothing else. The App private key stays in `.env`, read only by the control plane.

Default **`MDT_DEPLOY_MODE=git`**: `git clone` / `git pull` on Hammer (required for `git worktree` + push). Use **`MDT_DEPLOY_MODE=rsync`** only for quick local experiments (no draft PR).

```bash
export MDT_DEPLOY_HOST=hammer   # optional (the default)
export MDT_DEPLOY_DEST=~/dev/work-midnalabs/myDevToDos
export MDT_DEPLOY_BRANCH=ph1/gate-experiment
./scripts/hammer/deploy.sh
./scripts/hammer/sync-gh-auth.sh   # copy gh token from your workstation
```

After creating the GitHub App, put `GITHUB_APP_ID`, `GITHUB_APP_INSTALLATION_ID`, and `GITHUB_APP_PRIVATE_KEY` in a local file (one `KEY=value` per line, PEM as `\n` escapes) and run:

```bash
MDT_DEPLOY_HOST=hammer ./scripts/hammer/merge-env-file.sh ./github-app.env
MDT_DEPLOY_HOST=hammer EXPECT_INSTALLATION_TOKEN=200 ./scripts/hammer/installation-token-smoke.sh
```

`installation-token-smoke.sh` calls the operator route `POST /api/v1/github/app-check` (503 until the App is configured, then 200 with an expiry; it never returns a token).

## Ports

- Control plane: **9080** (`PORT`) — localhost; Funnel exposes it at `https://hammer-1.tailf3701e.ts.net`
- Runner: **9081** (`RUNNER_PORT`)
- `MDT_CONTROL_PLANE_URL=http://127.0.0.1:9080`

8080/8081 on Hammer are used by other services; do not switch back without freeing those ports.

## Gate smoke (T1.15/T1.16)

```bash
MDT_DEPLOY_HOST=hammer ./scripts/hammer/ph1-gate-api-smoke.sh
MDT_DEPLOY_HOST=hammer ./scripts/hammer/cleanup-smoke.sh   # removes what older smoke runs left behind
```

The smoke registers a reviewer with a random token, delivers a verdict through the run-complete route, and revokes the reviewer and archives its card before it exits.

## Operations

```bash
ssh hammer
./scripts/hammer/tailscale-funnel.sh
launchctl kickstart -k "gui/$(id -u)/com.mydevtodos.control-plane"
launchctl kickstart -k "gui/$(id -u)/com.mydevtodos.runner"
tail -f ~/dev/work-midnalabs/myDevToDos/logs/com.mydevtodos.control-plane.log
```

## Enable real runs (stub off)

1. SSH to Hammer and edit `~/dev/work-midnalabs/myDevToDos/.env`.
2. Set `MDT_RUNNER_STUB=0`, `GITHUB_OWNER`, `GITHUB_REPO`, and `GITHUB_APP_*` (see `docs/github-app.md`); `GITHUB_TOKEN` is only the control plane's read credential.
3. Add `ANTHROPIC_API_KEY` to `.env` if the Claude adapter should call the API; `render-runner-env.sh` passes it to the runner.
4. Restart LaunchAgents (`./scripts/hammer/deploy.sh` or `merge-env-file.sh` do it); ensure Funnel is running.
5. Open **https://hammer-1.tailf3701e.ts.net** and follow the [live dry run checklist](../../docs/PH1-gate-experiment-checklist.md#suggested-live-dry-run).

## SSH deploy access

Deploy scripts use `ssh hammer` (or `MDT_DEPLOY_HOST`). If you see **Permission denied (publickey)**, add the deploy machine’s public key to `~/.ssh/authorized_keys` on Hammer for user `la`, then retry `./scripts/hammer/deploy.sh`.

From WSL/Maya, print the line to paste on Hammer:

```bash
./scripts/hammer/print-authorized-key-line.sh
```

## Funnel troubleshooting

- Tailnet admin must allow [Funnel](https://tailscale.com/kb/1222/tailscale-funnel/) for your identity (ACL / node policy).
- On Hammer: `tailscale funnel status` and `tail -20 logs/com.mydevtodos.funnel.err.log`.
- **Public** reachability (GitHub needs this): `curl -fsS https://hammer-1.tailf3701e.ts.net/health` from a host without the Tailscale client. Tailnet-only checks are not enough for GitHub callbacks.

## Security

- `.env` is never synced and holds the App private key, both setup tokens and the control plane's `GITHUB_TOKEN`; the runner reads `.env.runner` instead.
- `MDT_RUNNER_SETUP_TOKEN` and `MDT_REVIEWER_SETUP_TOKEN` are separate secrets; a smoke or a new runner never gets the other role's token.
- Do not commit Hammer’s `.env` or `.env.runner`.
- Funnel exposes the control plane to the internet; keep PH1 stub/real runs scoped to dogfood repo and maintainer-only labels.
