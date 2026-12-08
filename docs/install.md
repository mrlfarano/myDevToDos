# Install (skeleton)

This document describes the **current** developer and Docker install. The under-15-minute production install (T6.1a) is not finished yet.

## Docker Compose (recommended for trying the stack)

```bash
git clone https://github.com/mrlfarano/myDevToDos.git
cd myDevToDos
docker compose up --build
```

| Service | URL |
| --- | --- |
| Web UI + API | http://localhost:8080 |
| Control plane health | http://localhost:8080/health |
| Runner health | http://localhost:8081/health |

Data persists in the `mdt-data` Docker volume (`SQLITE_PATH=/data/mydevtodos.sqlite`).

## From source

Requirements: Node.js 22.19+.

```bash
npm ci
npm run build
npm run dev
```

In another terminal:

```bash
node packages/cli/dist/cli.js health
```

Simulate a GitHub issue entering **Build** (requires `agent:delegate` first):

```bash
curl -sS -X POST http://127.0.0.1:8080/api/v1/integrations/github/issues \
  -H 'content-type: application/json' \
  -d '{"host":"github","hostId":"1","title":"Demo","body":"Do the thing","labels":["agent:delegate"]}'
curl -sS -X POST http://127.0.0.1:8080/api/v1/integrations/github/issues \
  -H 'content-type: application/json' \
  -d '{"host":"github","hostId":"1","title":"Demo","body":"Do the thing","labels":["agent:delegate","stage:build"]}'
curl -sS http://127.0.0.1:8080/api/v1/runs | jq .
```

With `MDT_RUNNER_SETUP_TOKEN` matching on control plane and runner, the local runner claims queued runs. Set `MDT_RUNNER_STUB=1` to complete runs without calling Claude Code. Otherwise the runner uses the Claude adapter, git worktrees, and (when `GITHUB_OWNER` / `GITHUB_REPO` are set) opens a draft PR via `gh`.

Register a **reviewer** runner with `MDT_RUNNER_ROLE=reviewer` and a separate setup token if you split credentials (T1.16). Configure the GitHub App per [`docs/github-app.md`](github-app.md) for per-run installation tokens and `mydevtodos/gates` checks. Helper: `./scripts/setup-github-app.sh`.

After `npm run build`, verify the Verify gate locally with `npm run smoke:gate` (T1.15/T1.16 path without GitHub). Bundle: `npm run verify:ph1`. With the API running, `./scripts/ph1-curl-gate-demo.sh` shows a blocked move to Review. For live CI sync, the dogfood workflow job is named **`verify`** (`.github/workflows/ci.yml`); matrix jobs show as `verify (22)` / `verify (24)` on GitHub — the gate normalizes those names when evaluating CI.

## Hammer (macOS, bare metal)

Internal host **Hammer** (`la@192.168.50.3`) runs the stack without Docker via LaunchAgents. Default ports are **9080** (control plane + UI) and **9081** (runner) because 8080/8081 are often taken by other services on that machine.

From a machine with SSH access to Hammer:

```bash
./scripts/hammer/deploy.sh
```

This rsyncs the repo to `~/dev/work-midnalabs/myDevToDos`, runs `npm ci && npm run build` with nvm Node 24, creates `.env` on first deploy (stub runner), and loads `com.mydevtodos.control-plane` / `com.mydevtodos.runner`. Logs: `~/dev/work-midnalabs/myDevToDos/logs/`. Redeploys keep the existing `.env`.

| URL | Purpose |
| --- | --- |
| http://192.168.50.3:9080 | Web UI + API |
| http://192.168.50.3:9080/health | Control plane |
| http://192.168.50.3:9081/health | Runner |

For PH1 live dry run on Hammer (T1.8): edit `.env` on the host — set `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_TOKEN` or GitHub App vars per [`docs/github-app.md`](github-app.md), set `MDT_RUNNER_STUB=0`, ensure `ANTHROPIC_API_KEY` is in the launchd environment (or add it to `.env` and restart agents). See [`scripts/hammer/README.md`](../scripts/hammer/README.md).

## Environment variables

| Variable | Component | Default |
| --- | --- | --- |
| `SQLITE_PATH` | control-plane | `./data/mydevtodos.sqlite` |
| `PORT` | control-plane | `8080` |
| `STATIC_ROOT` | control-plane | `packages/web/dist` (relative to cwd) |
| `MDT_CONTROL_PLANE_URL` | runner, CLI | `http://127.0.0.1:8080` |
| `RUNNER_PORT` | runner | `8081` |
| `MDT_HEARTBEAT_MS` | runner | `30000` |
| `MDT_RUNNER_HEALTH_URL` | CLI | `http://127.0.0.1:8081/health` |