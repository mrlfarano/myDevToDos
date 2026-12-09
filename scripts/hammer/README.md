# Deploy to Hammer

SSH: `la@192.168.50.3` (macOS arm64, nvm Node 24).  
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

Default **`MDT_DEPLOY_MODE=git`**: `git clone` / `git pull` on Hammer (required for `git worktree` + push). Use **`MDT_DEPLOY_MODE=rsync`** only for quick local experiments (no draft PR).

```bash
export MDT_DEPLOY_HOST=la@192.168.50.3   # optional
export MDT_DEPLOY_DEST=~/dev/work-midnalabs/myDevToDos
export MDT_DEPLOY_BRANCH=ph1/gate-experiment
./scripts/hammer/deploy.sh
./scripts/hammer/sync-gh-auth.sh   # copy gh token from your workstation
```

After creating the GitHub App, put `GITHUB_APP_ID`, `GITHUB_APP_INSTALLATION_ID`, and `GITHUB_APP_PRIVATE_KEY` in a local file (one `KEY=value` per line, PEM as `\n` escapes) and run:

```bash
./scripts/hammer/merge-env-file.sh ./github-app.env
EXPECT_INSTALLATION_TOKEN=200 ./scripts/hammer/installation-token-smoke.sh
```

## Ports

- Control plane: **9080** (`PORT`) — localhost; Funnel exposes it at `https://hammer-1.tailf3701e.ts.net`
- Runner: **9081** (`RUNNER_PORT`)
- `MDT_CONTROL_PLANE_URL=http://127.0.0.1:9080`

8080/8081 on Hammer are used by other services; do not switch back without freeing those ports.

## Gate smoke (T1.15/T1.16)

```bash
./scripts/hammer/ph1-gate-api-smoke.sh
```

## Operations

```bash
ssh la@192.168.50.3
./scripts/hammer/tailscale-funnel.sh
launchctl kickstart -k "gui/$(id -u)/com.mydevtodos.control-plane"
launchctl kickstart -k "gui/$(id -u)/com.mydevtodos.runner"
tail -f ~/dev/work-midnalabs/myDevToDos/logs/com.mydevtodos.control-plane.log
```

## Enable real runs (stub off)

1. SSH to Hammer and edit `~/dev/work-midnalabs/myDevToDos/.env`.
2. Set `MDT_RUNNER_STUB=0`, `GITHUB_OWNER`, `GITHUB_REPO`, and either `GITHUB_TOKEN` or `GITHUB_APP_*` (see `docs/github-app.md`).
3. Add `ANTHROPIC_API_KEY` to `.env` if Claude adapter should call the API.
4. Restart LaunchAgents; ensure Funnel is running.
5. Open **https://hammer-1.tailf3701e.ts.net** and follow the [live dry run checklist](../../docs/PH1-gate-experiment-checklist.md#suggested-live-dry-run).

## SSH deploy access

Deploy scripts use `ssh la@192.168.50.3` (or `MDT_DEPLOY_HOST`). If you see **Permission denied (publickey)**, add the deploy machine’s public key to `~/.ssh/authorized_keys` on Hammer for user `la`, then retry `./scripts/hammer/deploy.sh`.

From WSL/Maya, print the line to paste on Hammer:

```bash
./scripts/hammer/print-authorized-key-line.sh
```

## Funnel troubleshooting

- Tailnet admin must allow [Funnel](https://tailscale.com/kb/1222/tailscale-funnel/) for your identity (ACL / node policy).
- On Hammer: `tailscale funnel status` and `tail -20 logs/com.mydevtodos.funnel.err.log`.
- **Public** reachability (GitHub needs this): `curl -fsS https://hammer-1.tailf3701e.ts.net/health` from a host without the Tailscale client. Tailnet-only checks are not enough for GitHub callbacks.

## Security

- `.env` is not rsynced; `MDT_RUNNER_SETUP_TOKEN` is generated once on first deploy.
- Do not commit Hammer’s `.env`.
- Funnel exposes the control plane to the internet; keep PH1 stub/real runs scoped to dogfood repo and maintainer-only labels.
