# Deploying to Coolify

myDevToDos can deploy to a self-hosted [Coolify](https://coolify.io) instance.
The project's instance is `https://coolify.tailf3701e.ts.net/`. Coolify builds
the image from `docker/control-plane.Dockerfile` and runs the container. After
the `CI` workflow passes for a push to `main`, the `Deploy to Coolify` workflow
deploys **exactly the commit that passed**: it pins the Coolify application to
that commit, asks Coolify to deploy, waits for the deployment and checks the
health endpoint.

State of this path on Dec 9, 2026: the workflow is written and its steps were
tested against a stub of Coolify's API; it has not run against the real
instance. Both triggers need the workflow file on the default branch, and the
repository variables and secrets are not set. Until then every run of the
workflow ends with a notice and deploys nothing.

## What the container runs, and what it does not

The image starts the **control plane** only: the board, the REST API, the gate
engine and the GitHub App calls. It keeps its data in one SQLite file on a
volume, so a backup is a copy of that file.

It does not run **agents**. Agent and reviewer runs are executed by a separate
runner process that needs a checkout of the repository and the agent runtime
(`claude` for Claude Code). The runner can run on any machine that can reach the
control plane, for example on the Coolify host or on a developer's workstation.
See [install.md](install.md) for the runner settings; the rest of this page is
about the control plane.

## Why the deploy workflow joins Tailscale

The Coolify host is a **Tailscale** name (`*.ts.net`) and is not reachable from
the public internet. GitHub-hosted runners are not on the tailnet, so
[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) runs
`tailscale/github-action` to join the tailnet before calling the Coolify API. A
plain `curl` from a stock runner would fail.

The action is pinned to one commit of version 4.4.0. Version 4 is a JavaScript
action and needs a runner that can install Node.js 24 (`ubuntu-latest` can). It
removes its temporary tailnet node when the job ends. To update the pin, take
the commit the new release tag points to and replace the commit in `uses`:

```
gh api repos/tailscale/github-action/git/ref/tags/v4.4.0
```

If you prefer, run a **self-hosted GitHub runner** on a tailnet host (the Coolify
box, for example) and remove the Tailscale step.

## One-time setup

### 1. Create the application in Coolify

In the dashboard: create a project `myDevToDos` with a `production` environment,
add an application from this GitHub repository, set the build to **Dockerfile**
with `docker/control-plane.Dockerfile`, and set:

| Env var | Value | Needed for |
| --- | --- | --- |
| `PORT` | `8080` | The container listens here. |
| `SQLITE_PATH` | `/data/mydevtodos.sqlite` | Keeps the data on the volume. |
| `STATIC_ROOT` | `/app/packages/web/dist` | Serves the web app. |
| `MDT_RUNNER_SETUP_TOKEN` | `openssl rand -hex 32` | Operator routes. Without it these routes answer 503. Keep it off runner hosts. |
| `MDT_IMPLEMENTER_SETUP_TOKEN` | `openssl rand -hex 32` | Implementer runner registration without the operator token. Set it: while it is unset, registration accepts the operator token. |
| `MDT_REQUIRED_CI_CHECKS` | `"verify (22),verify (24),Container images and Compose smoke"` (this repository's three) | The names the Verify gate requires. Unset, CI is never a success and nothing leaves Verify. |
| `MDT_REVIEWER_SETUP_TOKEN` | `openssl rand -hex 32`, different from the one above | Reviewer runner registration. Without it reviewers cannot register and no item passes Verify. |
| `GITHUB_OWNER`, `GITHUB_REPO` | `mrlfarano`, `myDevToDos` (or your fork's owner and name) | Reading CI for pull requests of this repository; gate checks only for them. |
| `GITHUB_APP_ID`, `GITHUB_APP_INSTALLATION_ID`, `GITHUB_APP_PRIVATE_KEY` | From [github-app.md](github-app.md) | Reading check runs through the App and publishing the `mydevtodos/gates` check. Without the App, set `GITHUB_TOKEN` to a token that can read check runs instead. |
| `GITHUB_TOKEN` | A fine-grained token with **issues: read** for this repository | `POST /api/v1/integrations/github/sync`, which reads open issues when an item is edited outside the issue. The App takes over only when it has the `issues: read` permission: the manifest in this repository requests it, an App created before Dec 9, 2026 needs it added by hand ([github-app.md](github-app.md)). |
| `MDT_BOARD_TOKEN` | optional, `openssl rand -hex 32` | When the application's URL is reachable from the public internet: the board and run transcripts then need `authorization: Bearer <token>`. The web UI sends no token yet, so leave it unset while the URL is private. |

Optional: `MDT_CI_SYNC_INTERVAL_MS` (default `60000`), how often CI and the pull
request head are re-read for items in Verify or Review. Webhooks are not built
yet, so without these reads the gate does not open.

Add a **persistent volume** mounted at `/data`, and set the health check path to
`/health`. (This can also be done through the API: `POST /api/v1/applications/public`
for a public repository, `POST /api/v1/applications/private-github-app` for a private
one, or the Coolify MCP `create_application` tool.)

**Turn Auto Deploy off, and leave every other deploy path alone, until the first
green workflow run has verified the pin.** Before that first run no commit is
pinned: a deployment started by anything other than the workflow deploys whatever
`HEAD` of the branch is at that moment, tested or not. That is Coolify's own git
webhook (a new application has Auto Deploy on, and the webhook deploys every push
it sees from the moment it exists), the dashboard's **Deploy** button and the
Redeploy and Rollback actions, the MCP Deploy tool, and the deploy on application
creation. So:

- Leave immediate deploy off when you create the application (no **Deploy** after
  creation; `instant_deploy` false through the API).
- Turn Auto Deploy off before you connect the repository's webhook, and do not use
  the dashboard's deploy actions or the MCP Deploy tool until the first green
  workflow run on `main` has pinned a commit (step 7 shows how to check the pin).
- Previews are outside this guarantee: a preview deployment (Coolify's **Preview
  Deployments**, a separate switch that is off by default) deploys the pull
  request's commit, which no CI run on `main` has verified. Leave it off, or accept
  that previews run untested commits.

Auto Deploy:

- In the dashboard: application → **Advanced** → Auto Deploy off.
- Through the API: the create call takes `"is_auto_deploy_enabled": false`; for an
  existing application, `PATCH /api/v1/applications/{uuid}` with
  `{"is_auto_deploy_enabled": false}`.
- Check it, with the API token of step 2 and the UUID of step 3:

  ```
  curl -sS "$COOLIFY_URL/api/v1/applications/$COOLIFY_APP_UUID" \
    -H "Authorization: Bearer $COOLIFY_TOKEN" | jq .settings.is_auto_deploy_enabled
  ```

  It must answer `false`.

The application's own URL is whatever domain you give it in Coolify. A dashboard
that only the tailnet can reach does not make that URL private: check the domain
you set and, for a public one, set `MDT_BOARD_TOKEN`. Routes that change state
need the operator token (`MDT_RUNNER_SETUP_TOKEN`) or a registered runner's own
token; registering a reviewer runner needs `MDT_REVIEWER_SETUP_TOKEN`.

### 2. Create an API token

Keys & Tokens → API Tokens → create a token with the abilities **`read`**,
**`write`** and **`deploy`**. The workflow uses `write` to pin the application to
the tested commit and turn auto deploy off (`PATCH /api/v1/applications/{uuid}`),
`deploy` to start the deployment (`POST /api/v1/deploy`) and `read` to read the
application back and follow the deployment (`GET /api/v1/applications/{uuid}`,
`GET /api/v1/deployments/{uuid}`). Copy it once.

### 3. Copy the application UUID

Open the application → copy its **UUID** (the same value as in the deploy
webhook URL, `https://coolify.tailf3701e.ts.net/api/v1/deploy?uuid=<app-uuid>`).
The workflow deploys this application only, and accepts a deployment only when
Coolify reports it for this UUID.

### 4. Create a Tailscale OAuth client

At <https://login.tailscale.com/admin/settings/oauth>, create an OAuth client with
the `auth_keys` scope and tag `tag:ci`. Ensure your tailnet ACLs let `tag:ci`
reach the Coolify host on port 443. The action's `tags` setting must match the
tags of the client.

The action also supports Tailscale's OIDC federated identity (`audience` input),
which needs no client secret in the repository. That is not set up here.

### 5. Add GitHub repository variables and secrets

Settings → Secrets and variables → Actions:

| Kind | Name | Value |
| --- | --- | --- |
| Variable | `COOLIFY_URL` | `https://coolify.tailf3701e.ts.net` (no trailing slash) |
| Variable | `COOLIFY_APP_UUID` | the application UUID from step 3 |
| Secret | `COOLIFY_TOKEN` | the API token from step 2 |
| Secret | `TS_OAUTH_CLIENT_ID` | Tailscale OAuth client id |
| Secret | `TS_OAUTH_SECRET` | Tailscale OAuth client secret |
| Variable, optional | `COOLIFY_HEALTH_URL` | `https://<application URL>/health`; when set, the workflow fails unless the endpoint answers HTTP 200 with `"status": "ok"` within two minutes after the deployment finished. Not checked when `COOLIFY_WAIT` is `false`. |
| Variable, optional | `COOLIFY_WAIT` | `true` (default): the workflow waits until the deployment finishes and fails when it fails. `false`: it stops after Coolify accepts the request. |
| Variable, optional | `COOLIFY_WAIT_SECONDS` | `900` (default): how long to wait for the deployment. |

Set the two variables and the three secrets together, or none. With none set the
workflow notices and exits; with some set it fails, because a partial
configuration would otherwise join the tailnet and then stop, or call Coolify
with a token that cannot do every step.

## How it runs

1. Push to `main` → the `CI` workflow runs (lint, build, tests, smokes, images).
2. On CI success, `Deploy to Coolify` runs. It deploys nothing when the CI run
   was for another branch, a pull request, another repository's fork of the
   workflow, or a failed run.
3. It resolves the commit: the head of the CI run, or for **Run workflow** the
   commit the workflow was started from. **Run workflow** deploys only when it is
   started on the `main` branch. Either way it checks with GitHub that CI
   succeeded for that exact commit after a push to `main`.
4. It checks the configuration and joins Tailscale.
5. It pins the application to the commit (`git_commit_sha`), turns **Auto
   Deploy** off (`is_auto_deploy_enabled: false`), and reads the application
   back. It stops unless the pin is the commit and auto deploy is off.
6. It asks Coolify to deploy the application, retrying when Coolify's deployment
   queue is full, and requires a deployment id for this application in the answer
   (Coolify answers HTTP 200 also when it refuses). The deploy request takes no
   commit: Coolify builds what the application is pinned to, which is why the pin
   is set and read back first.
7. It waits for the deployment to finish and, when `COOLIFY_HEALTH_URL` is set,
   checks that the health endpoint answers HTTP 200 with `"status": "ok"`. With
   `COOLIFY_WAIT=false` it stops once Coolify accepts the request and runs no
   health check: the new version is not running yet at that point.

Auto Deploy is the one setting the workflow changes on the application. With it
on, Coolify's own git webhook deploys every push it sees, including a commit
whose CI failed, and this workflow could not prevent that. With it off, the
webhook deploys nothing and every deployment goes through the steps above. A
failed CI run never triggers a deploy. A manual deploy (the dashboard's Deploy
button, the MCP `deploy` tool) deploys the pinned commit, which is always a
commit CI passed, until someone changes the pin or turns Auto Deploy on.

The pin names the last commit the workflow managed to pin. That is always a
commit CI passed, and it is not necessarily the latest green commit: when
Coolify refuses the pin update for commit B, the pin stays on the earlier
commit A, and the run stops at the pin step. When Coolify refuses to queue the
deployment, or the deployment fails, the application stays pinned to that
commit while the running containers may still be the previous one. The
workflow's deploy and wait steps stop there, so the failed run is visible; a
manual deploy afterwards builds the pinned commit.

The workflow is the only writer of the pin. Coolify reads the pin when it queues
a deployment, so a pin changed by hand between the workflow's pin step and its
deploy step would decide what is built; the two run seconds apart in one job,
and the read-back in between stops the job when the pin is not the tested commit.

## Checking a deployment

1. The workflow log names the commit, the application, the deployment id and
   ends with "Deployment … finished" and "Health check passed" (no health line
   when `COOLIFY_HEALTH_URL` is unset or `COOLIFY_WAIT` is `false`).
2. In Coolify, the application shows the deployment and the commit it is pinned
   to (Source → Commit SHA).
3. From a machine that can reach the application:
   `curl -fsS https://<application URL>/health` answers
   `{"status":"ok","service":"control-plane",…}`.
4. Open the application URL: the board loads and the Control plane panel shows
   the same health status.

## Stopping or moving deploys

Delete the two variables and the three secrets to stop automatic deploys without
removing the workflow. The application then stays pinned to the last commit the
workflow pinned (a commit CI passed), with Auto Deploy off, so nothing deploys
until you act: set its commit to
`HEAD` and turn Auto Deploy on in Coolify to deploy the branch tip on every push
again.

The workflow is bound to `main` of the repository it runs in. It never deploys
another branch, a pull request head, or a fork.
