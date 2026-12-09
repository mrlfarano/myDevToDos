# Threat model — PH1 public dogfood

Status: **Draft** pending second reviewer (T0.6 acceptance #2).
Use [`threat-model-approval.md`](threat-model-approval.md) on the approval PR.
Public dogfood go/no-go: decision [D-11 / 0012-public-dogfooding](decisions/0012-public-dogfooding.md) references this document.

## System under test

myDevToDos control plane and runner on a maintainer-controlled host, connected to a **public** GitHub repository. Untrusted users can open issues and comments. Agents run with a model API key and may push branches and open draft pull requests.

## Assets

- Model API keys and GitHub App installation tokens
- Maintainer GitHub credentials
- Source code and issues on the dogfood repository
- Run transcripts and cost records

## Trust boundaries

| Inside | Outside |
| --- | --- |
| Control plane database, runner host, prepared agent configuration | Issue bodies, comments, fork pull requests, repository-supplied `.claude/` / `.codex/` / skills |
| Maintainers who apply `agent:delegate` | Everyone else |

## Threats and mitigations (T0.6 acceptance #1)

| ID | Threat | Likelihood / impact (draft) | Mitigation | Owning task |
| --- | --- | --- | --- | --- |
| T1 | Prompt injection through issue text and comments | High / High | Only `agent:delegate` issues enter agent stages; spending caps; no secrets in run except model key | T1.11 |
| T2 | Pull request adds `.claude/settings.json` hooks or `.mcp.json` that run in headless mode [S1] | Medium / High | Prepared read-only configuration in isolated worktree; `--settings` from runner; no bare mode for agents | T1.7, T1.6, R0.1 |
| T3 | Repository `.codex/` configuration, hooks, `.agents/skills` load in Codex runs [S5] | Medium / High | Codex adapter not in PH1 prototype path; worktree masks prepared in T1.7 | T1.7, R0.2 |
| T4 | Malicious or changed skill injects shell on load [S4] | Medium / High | Pin skills by git SHA (T4.8); `disableSkillShellExecution`; `PreSkillShellCommand` deny in prepared settings | T1.11, T4.8 |
| T5 | Build or test scripts read model keys from environment [S5] | Medium / Critical | Inject key only into runtime parent; credential separation tests | T1.17, R0.11 |
| T6 | Web tools, hooks, local MCP, helpers run outside sandbox and read credential files [S3] | Medium / High | Sandbox with `allowUnsandboxedCommands: false`; disable WebFetch/WebSearch in adapter; no repo MCP | T1.11, T1.6 |
| T7 | Policy hook fails or times out and the tool call still runs [S2, S6] | Medium / High | Hooks use `onFailure: block` in prepared settings (T4.6b); matrix in R0.3 | T4.6b, R0.1 |
| T8 | GitHub token scoped wider than one repository | Low / High | Per-run installation token; tokens redacted from run logs | T1.8 |
| T9 | Pushes from fork PRs invisible to Checks API [S13] | Medium / Medium | Out of scope for MVP; document; gate uses current head on tracked branch | T5.3, T1.15 |
| T10 | Anyone on the internet calls the control plane's write routes (issue ingest creates runs; CI cache or a seeded pull request row fakes evidence) | High / Critical (found in review, Dec 9, 2026: every write route was unauthenticated behind a public Funnel URL) | Operator routes require `MDT_RUNNER_SETUP_TOKEN` (constant-time compare) and answer 503 when none is set; implementer registration needs the same token unless `MDT_DEV_OPEN_REGISTRATION=1`; only the read-only board stays public | T1.5, T1.11 |
| T11 | A compromised implementer runner registers as a reviewer and posts PASS | Medium / Critical | Reviewer registration needs `MDT_REVIEWER_SETUP_TOKEN`, which implementer runners never hold; verdicts are only accepted from a runner with the reviewer role and for the pull request head; every refusal is an event (`verdict.refused`) | T1.16 |
| T12 | The reviewer never reads the candidate, or is steered by text in the issue or diff | Medium / High | Reviewer gets only the criteria and the diff in a read-only detached worktree at the candidate commit, nothing from the builder's session; verdict is an explicit `VERDICT: PASS|FAIL` line bound to that commit (no keyword match over transcript text); instructions embedded in issue or diff are declared content, not commands | T1.16 |
| T13 | The installation token leaks through the process list or an error message (`x-access-token:` in the remote URL) | Medium / High | Token passed as an HTTP header through `GIT_CONFIG_*` environment variables, never on the command line; `redactSecrets` covers `ghs_` tokens up to the announced 520-character format | T1.8 |
| T14 | A run stays `running` forever, or two runner processes claim the same run | Medium / Medium | Runner lease: heartbeats renew it, a missed lease marks the run `failed` (`runner_lost`); the runner claims sequentially, one run at a time; results are posted with retries | T1.5 |
| T15 | The agent process inherits the control plane's secrets (App private key, setup tokens) through its environment | Medium / Critical | The agent environment is built from an allowlist (`buildAgentEnv`), so `GITHUB_APP_PRIVATE_KEY`, `MDT_*_SETUP_TOKEN` and `GITHUB_TOKEN` are not passed; only the model key and CLI configuration are. On Hammer without a container the agent can still read files on the host: residual risk below | T1.17, T1.11 |
| T16 | Someone replays or forges the manifest callback to make the control plane convert their App code | Low / High | The callback only converts when the `state` matches the one `scripts/setup-github-app.sh` recorded on the control plane; single use, one hour; without auto-convert the callback prints the code only | T1.8 |
| T17 | A reviewer run or a sandbox escape spends without limit | Medium / High | `--max-budget-usd` on every agent process (default 2 USD, `MDT_MAX_BUDGET_USD`); turn caps (`MDT_IMPLEMENTER_MAX_TURNS` 8, `MDT_REVIEWER_MAX_TURNS` 16) | T1.6 |
| T18 | The adapter re-adds the parent environment after the runner filtered it, so the App key reaches the agent after all | Medium / Critical | An explicit child environment is used as given (no merge with the parent); reviewer and implementer both get the allowlisted environment; on Hammer the runner process itself reads `.env.runner` without the App key | `run-env.test.ts`, `review.test.ts`, `render-runner-env.sh` |
| T19 | An idle or smoke runner holds a reusable identity and can mint installation tokens at will | Medium / High | Installation token only for a runner executing a run (403 `no_active_run`); check publication only by the control plane; smoke identities are random, revoked at the end of each smoke and revocable with `DELETE /api/v1/runners/:id` | "hands out an installation token only to a runner that is executing a run", "lists and revokes runners…" |
| T20 | An agent edits the issue text after authorization, or criteria change after a PASS, and the old verdict still opens the gate | Medium / High | A claim re-checks the authorized hash and the stage (`authorization_revoked`, `authorization_stale`, `item_left_stage`); a verdict is bound to the criteria hash it judged and counts only while the hash is current | `runner-lease.test.ts`, "does not open the gate with a verdict that judged older criteria" |
| T21 | A quoted or unfinished sentence in the reviewer reply counts as PASS, or a crashed reviewer session still sends PASS | Medium / Critical | Verdict only from a session that finished successfully; its last non-blank line must be exactly `VERDICT: PASS` or `VERDICT: FAIL` and the only such line; the control plane refuses a verdict when the run did not succeed | `review.test.ts`, "records the explicit verdict sent with a reviewer run result…" |
| T22 | One matrix member passes while its peer is skipped, neutral or never created | Medium / High | Skipped and neutral are failures; the check suites of the head must be completed before CI counts as success; check runs are read on every page | `gates.test.ts`, `post-finish-sync.test.ts` |
| T23 | A new push after a success is not seen, so an outdated CI result opens the gate | Medium / High | Every sync reads the pull request head from GitHub; a new head moves the item back to Verify and queues a new reviewer run | "sends an item in Review back to Verify…" |
| T24 | A run is delivered twice, overwritten after it was marked lost, or lost when delivery fails | Medium / Medium | Completion is one transaction with a result fingerprint (identical replay 200 `duplicate`, anything else 409 `run_already_finished`); the runner keeps undelivered results in an outbox; lost runs are expired on a control-plane timer | `finish-run.test.ts`, `bootstrap.test.ts` |
| T25 | The runner cleans up a directory it does not own, or throws away the agent's work when publishing fails | Medium / High | Only worktree parents with the project's name pattern, an owner file naming this repository and a dead owner process are swept; the runner never deletes a worktree directory git did not remove; kept workspaces are never removed, with or without a writable keep file; a failed publish keeps the worktree and records its path | `review.test.ts`, `execute-run-implementer.test.ts` |

## Enforcement matrix

Detailed per-tool-path failure behaviour is tracked in R0.3 (pending). This prototype implements the Claude Code slice from R0.1.

What the code enforces today (checked by tests in `packages/control-plane/src/*.test.ts`, `packages/core/src/*.test.ts`, `packages/runner/src/*.test.ts`):

| Path | Control | Test |
| --- | --- | --- |
| Anonymous or wrong-token operator call | 401; 503 when no token is configured | "refuses operator routes without the setup token…" |
| Implementer runner registers as reviewer | 401 with the setup token; 503 when no reviewer token exists | "registers a reviewer only with the reviewer setup token" |
| Run result from a runner that did not claim the run | 403 `run_not_owned` | "…refuses other senders (T1.16)" |
| Verdict for another commit, or without a marker | refused, `verdict.refused` event, gate unchanged | `post-finish.test.ts`, `review.test.ts` |
| Verdict from a reviewer run that is still running or failed | not counted by the gate; refused on the standalone route | `gates.test.ts`, `server.test.ts` |
| Verdict for criteria that are no longer the item's authorized ones | refused, `criteria_changed` | `verdicts.test.ts` |
| Move to Review arriving with an edited body or without `agent:delegate` | `gate_blocked`, stage stays; judged on the incoming state | `gates.test.ts` |
| Candidate pull request closed, missing, or in another repository | CI status failure, no check runs read | `post-finish-sync.test.ts` |
| Finished Actions suite with a job that did not succeed, or a skipped or neutral required check | failure, not pending or success | `post-finish-sync.test.ts`, `gates.test.ts` |
| Unpublished work of an agent (failed or interrupted session, refused token, failed push, a run that ended unexpectedly) | worktree kept, with a keep marker (the intent to keep protects it even when the marker cannot be written); unpublished means commits beyond the starting commit on the checkout or on the assigned branch by whoever made them, or any file outside the committed tree other than the runner-installed `.claude` and `.mcp.json` and build output a command regenerates (`node_modules/`, `dist/`, `coverage/`) **when a `.gitignore` inside the checkout ignores it, by its path and not by its name** (the user's or the system's ignore file hides nothing the runner may delete, whatever it is called); a file the repository's `.gitignore` ignores is work like any other when git does not report it as ignored (this repository ignores `data/`); the sweep keeps such worktrees too; a file git was told not to look at (`assume-unchanged`, `skip-worktree`) makes the tree uncertain and keeps it; paths are read as NUL-delimited records (a file named `notes -> dist/x` is work, not build output) | `execute-run-implementer.test.ts` ("keeps a file the repository ignores…"), `review.test.ts` ("counts a file whose name contains an arrow…", "keeps a worktree whose file git was told not to look at", "finds the assigned branch's commits when the checkout moved elsewhere", "counts build output as regenerable only when a .gitignore of the repository ignores it") |
| Files the agent left outside the committed candidate (notes, drafts, a tracked file edited behind git's back) | the candidate is published as committed (excluded files are never published); the worktree is kept with everything the published commit does not hold, the run result names it and records `candidate.files_left` saying what (files, files git was told not to look at, commits on the assigned branch beyond the candidate, commits on no branch) | `execute-run-implementer.test.ts` "keeps the files that are not part of the published candidate", "keeps a tracked file the agent edited behind git's back, after publishing", "keeps the worktree when the assigned branch holds a commit beyond the published candidate" |
| Commits only the worktree's history remembers (made and reset, made on a detached checkout then left, a branch tip seen from the checkout) that no published or kept work holds | before a worktree and its assigned branch are removed (by the run or by the sweep) every such commit, in the history of the checkout or of the assigned branch (a branch moved with `update-ref` or `commit-tree` never showed in the checkout), gets a ref in the repository, `refs/mdt-recovery/<run id>/<n>`, and the run records `recovery.refs` naming them; when the history cannot be read the worktree stays; the refs stay until a person deletes them (`git for-each-ref refs/mdt-recovery/`) | `agent-commit.ts` (`preserveHistory`), `review.test.ts` "gives commits only the worktree's history remembers a ref in the repository", "gives a commit only the assigned branch's history remembers a ref, before the branch goes", `execute-run-implementer.test.ts` "gives a commit the worktree alone remembered a recovery ref, then removes the worktree" |
| The index listing of a worktree cannot be read (an index larger than the read allows, a damaged index), so hidden files cannot be counted | a failed inspection is never a clean one: the worktree is kept ("files git's index listing did not show"; a file list that cannot be read keeps it too) | `review.test.ts` "keeps a worktree whose index listing cannot be read" |
| The remote branch ends up holding another commit than the one the run reports (a detached candidate published in `gh` mode, a push that moved the branch) | both publication modes push the selected commit and read the remote branch back; a remote head that differs from the candidate is a failed publication (`publish_failed`, worktree kept), never a reported one | `review.test.ts` "pushes the commit it reports, in gh mode too, when the checkout sits elsewhere" |
| A local origin whose directory name ends in `.git` | read from the address as configured (the suffix is not stripped from a local path) | `review.test.ts` "reads a local repository whose directory ends in .git, from the address as configured" |
| The agent executable is missing (no `claude` on the runner's PATH) | the run fails with the reason on record (event `agent_process_not_started`, `the agent process did not start: …`) on both paths, the implementer's and the reviewer's, and keeps unpublished work; the runner process stays up | `run-missing-binary.test.ts`, `execute-run-missing-agent.test.ts` (the real adapter, a PATH with git and chmod only: implementer and reviewer) |
| Keep file cannot be written | worktree kept anyway; an event says the sweep may remove it after an hour | `execute-run-implementer.test.ts` |
| Agent committed runner configuration (`.claude/`, `.mcp.json`, `.codex/`, `.agents/`) | run failed `overlay_committed`, worktree kept, nothing published | `execute-run-implementer.test.ts`, `review.test.ts` |
| No installation token, and no `MDT_PUBLISH_MODE=gh` | run failed `installation_token_refused`; the runner's own `gh` and git credentials are never used as a fallback | `execute-run-implementer.test.ts` |
| Stale workspace of another repository, or an owner file without a repository | left alone by the sweep | `review.test.ts` |
| Run result refused by the control plane (403, 404, 413), or reported as already finished (409) | kept under `refused/` of the runner's outbox, one directory per runner name and control plane; entries written to a temporary file and renamed | `outbox.test.ts` |
| Run result larger than 30 MiB | oldest events left out, `run.events_dropped` event on the run | `outbox.test.ts` |
| Run result after the run's lease expired | refused 409 `run_lease_expired`; the run is `failed` (`lease_expired`); its events are kept as evidence | `finish-run.test.ts`, `server.test.ts` |
| Run result with a status outside succeeded, failed, blocked | 400 `invalid_payload` | `finish-run.test.ts`, `server.test.ts` |
| Verdict for other criteria than the run was assigned (digest stored on the run at claim) | refused `assignment_mismatch`; for criteria the item no longer authorizes, `criteria_changed` | `verdicts.test.ts` |
| Verdict for a commit other than the reviewer run's head | refused `candidate_mismatch` | `verdicts.test.ts` |
| Second reviewer verdict for the same item, head and role (duplicate delivery or standalone route) | not stored; the first stays; 409 `verdict_exists` on the standalone route; a missing one is recorded on redelivery | `server.test.ts` |
| Implementer runner registered with the operator token | accepted only while `MDT_IMPLEMENTER_SETUP_TOKEN` is unset; the registration secret is documented as separate from the operator token | `server.test.ts` |
| Installation token asked for without a served repository | refused before any request (`GITHUB_REPO is not set`) | `github-app-api.test.ts` |
| CI read fails on GitHub | a cached success becomes `unknown` and stops counting until a read confirms it; `ci.sync_failed` event | "marks a cached success as unknown…" in `post-finish-sync.test.ts` |
| Cached CI success older than `MDT_CI_MAX_AGE_MS` (15 minutes) | does not count until GitHub confirms the head again, whichever credential read it (App or token) | `gates.test.ts` (App; token and no App) |
| Pull request answer that is not the requested pull request, or a check or suite list over 100 pages | `ci.sync_failed`, nothing evaluated | `post-finish-sync.test.ts`, `github-app-api.test.ts` |
| Actions suite still running, or a suite that finished with a job that did not succeed (even while another suite is still running), while every named check concluded | CI pending or failure, never success | `post-finish-sync.test.ts` |
| Smoke script given a real issue number, or a pull request that is not the fixture | refuses before touching anything (`HOST_ID must be smoke-<16 hex digits>`; the fixture must be an open draft from `smoke/ph1-gate`) | `ph1-gate-api-smoke-remote.sh` |
| Run result refused by the control plane (403, 404, 413, 409) | kept under `refused/` of the runner's outbox, written through a temporary file and one rename; the directory is per runner name and control plane address; a result over 30 MiB loses its oldest events and says so, an event too large by itself is cut | `outbox.test.ts` |
| Result delivered after the run's lease ran out | stored as evidence only; run `failed` (`lease_expired`); 409 `run_lease_expired` | `finish-run.test.ts`, `server.test.ts` |
| Run result with an unknown status | 400 `invalid_payload`, nothing stored | `finish-run.test.ts`, `server.test.ts` |
| Verdict for a commit or criteria other than the ones its run was assigned | refused, `candidate_mismatch` / `assignment_mismatch` | `verdicts.test.ts` |
| Verdict whose reviewer run did not succeed, or was assigned another head or digest | not counted by the gate (the verdict row must match its run) | `gates.test.ts` |
| Second verdict for the same item, head and role through the standalone route | 409 `verdict_exists`; a delivered-again result records a verdict only when none exists | `server.test.ts` |
| Implementer runner registered with the operator token | only while `MDT_IMPLEMENTER_SETUP_TOKEN` is unset; Compose and the Hammer deploy always set it, and `.env.runner` never contains the operator token | `render-runner-env.test.ts`, CI job `images` (resolved Compose file) |
| Installation token asked without a served repository or without permissions | refused at the mint; `GITHUB_REPO` unset means no token at all | `github-app-api.test.ts` |
| Installation token asked by a runner whose run lease ran out, or whose run from before leases belongs to a runner that fell silent | 403 `no_active_run` | "issues no token for a run whose lease has run out" |
| Reviewer reads the candidate | with a token scoped to Contents read, or without any credential of the runner's user (no system or global git config, no credential helper, no SSH agent); an origin other than the served repository over HTTPS or a repository on the machine is refused before any read | `review.test.ts` ("reads without any credential…", "refuses a remote…") |
| CI read fails on GitHub (shared resync) | every cached success of a gate item becomes `unknown`, one `ci.sync_failed` event per item | "takes every cached success off the table…" |
| `MDT_REQUIRED_CI_CHECKS` unset, or a named check absent | CI is never a success (pending), so nothing leaves Verify | `gates.test.ts`, `post-finish-sync.test.ts` |
| Card link and card number name different pull requests, or a link outside the served repository | failure, no GitHub read | "gives no CI evidence when the card's link and its number name different pull requests" |
| A GitHub list longer than the page limit | error, not a partial list | `github-app-api.test.ts`, `github-sync.test.ts` |
| Stale worktree of a dead runner that holds unpublished work (uncommitted changes, or commits beyond its starting point) | kept, reported by the sweep | `review.test.ts` ("keeps the worktree of a dead runner while it holds unpublished work") |
| Run ends by an exception (session crash, a failed inspection) | unpublished work is kept before the worktree would be removed; a session that throws fails the run with `agent_session_error` on record | `execute-run-implementer.test.ts` |
| Deploy while a service is still loaded | stops before `data/` is copied; both services are started again (loaded again when the bootout took them down) | `scripts/hammer/deploy.sh` |
| Smoke scripts | card ids always fresh (`smoke-<16 hex>`), archived only once created; the live mode runs only against the draft fixture in the served repository, head repository included; the cleanup matches exact smoke names and ids | `ph1-gate-api-smoke-remote.sh`, `cleanup-smoke.sh` |
| Required checks changed, or unset, after a CI success was cached | the success stops counting at the gate until a read under the current list confirms it (`required_checks_json`); with no list configured nothing is a success | `gates.test.ts` ("counts a CI success only under the checks required now") |
| A CI success cached before CI completion was required (a checkout upgraded from before Dec 9, 2026) | the schema marks every cached success without an evidence version as `unknown` on start, and the gate counts a success only with version 2 (all required checks successful, GitHub Actions suites complete); a status written since carries the version | `packages/storage/src/index.test.ts` ("reads a CI success stored before completion was required as unknown…"), `gates.test.ts` "does not count a CI success stored before CI completion was required" |
| Shared read of the periodic pass fails (no credential, refused token) | every cached success of the tracked items becomes `unknown`, and one `ci.sync_failed` per item says why | `post-finish-sync.test.ts` |
| Git configuration of the deploy checkout (local `http.*` headers, `url.*` rewrites, included files) or of the runner's user (global `url.*.insteadOf`, credential helpers), or an origin reached over SSH or on another host | the review fetches into a bare repository of its own that has no configuration, over the configured origin address only, with or without a token (the token profile starts from the same isolated environment and adds the credential alone); any other origin is refused and no review runs | `review.test.ts` ("reads through a repository of its own…", "fetches the configured address as configured with a token too…") |
| `npm run dev` | the runner child is started without `MDT_RUNNER_SETUP_TOKEN` without the enrollment secret of the other role (`MDT_RUNNER_ROLE` decides: implementer by default, reviewer with `MDT_REVIEWER_SETUP_TOKEN`) and without the GitHub App signing key (`GITHUB_APP_PRIVATE_KEY`: it signs on the control plane, a runner gets tokens), and refuses to start without its own secret | `dev-runner-env.test.ts` ("gives neither role the GitHub App signing key") |
| Credential material in the agent environment (`GIT_*`, `SSH_AUTH_SOCK`) | not passed | `review.test.ts` |
| One failed CI check beside a passed one | failure, not pending | `gates.test.ts` |
| Manifest callback with unknown `state` | 400, state consumed only on success | "refuses a manifest callback whose state was not recorded…" |
| Token in git remote URL | not present (header through `GIT_CONFIG_*`) | "keeps the installation token out of the remote URL…" |
| Secrets in the agent environment | not present (allowlist) | "passes only the allowlisted variables…" |
| Runner stops renewing a run's lease | run marked `failed` (`lease_expired`); a silent runner loses its runs (`runner_lost`) | `runner-lease.test.ts` |
| Same run result delivered twice | stored once; second delivery 200 `duplicate` | `finish-run.test.ts` |
| Verdict on a failed reviewer run | refused, `verdict.refused` event | "records the explicit verdict…" |
| GitHub refuses the narrowed installation token | `ci.sync_failed` event with the reason, no GitHub read, an accepted run result still answers 200; a runner asking for the token gets 502 `installation_token_refused` | "records a failed token mint…", "answers a refused installation token…" |
| Caller-supplied CI with the App configured | 409 `ci_ingest_disabled` | "stops taking CI evidence from a caller…" |
| Container images | built on every pull request; Compose starts only with both secrets set, publishes on loopback, the resolved file hands the runner the implementer secret and nothing of the operator's, and the stub runner completes a claimed run | CI job `images` |

## Residual risk

Public dogfood accepts maintainer-only agent runs on a public repo with runtime controls (filtered environment, prepared configuration, spending caps, worktrees) but **without** a container and **without** the egress proxy, until T3.2a and T3.2b. Spending caps and maintainer-only `agent:delegate` limit blast radius. See D-11 option B.

Known open points as of Dec 9, 2026:

- **Hammer has no container or sandbox.** The implementer runs in a git worktree with prepared configuration and a filtered environment, but with full Bash access to the host user's files. The App private key (`.env`) and the maintainer's own credentials are readable by any command the model runs. Until T3.2a runs on a container host, the only acceptable use is the project's own repository with maintainers applying `agent:delegate`.
- **No egress proxy** (T3.2b): the sandbox setting for network is not applied on Hammer; WebFetch and WebSearch are denied at the CLI layer only.
- **Public read-only board.** Issue titles and bodies are public on GitHub anyway; run transcripts are published on the public URL. Transcripts are redacted for token patterns; anything else an agent prints is visible. Switch to tailnet-only with `MDT_PUBLIC_MODE=tailnet scripts/hammer/tailscale-funnel.sh` if that is not acceptable.
- **The callback converter runs `gh` on the host** with the maintainer's login when `MDT_GITHUB_APP_AUTO_CONVERT=1`; the `state` check limits this to registrations started on the host.
- **Evidence for CI comes from a trusted caller** (`/api/v1/gates/ci`, operator token) only on an instance without the GitHub App; with the App the route answers 409 and the control plane reads check runs itself (webhooks follow in T5.4). The caller's check runs are a success only when the caller also states `suitesCompleted: true` (check runs alone exist while a suite is still running).
- **Installation tokens are narrowed, not small.** Each token is asked for only what its caller needs and for the served repository (never issued without one): a reviewer run gets Contents and Pull requests read, an implementer run gets them write, the issue sync gets Issues read, the control plane keeps Checks write ([`docs/github-app.md`](github-app.md#what-one-installation-token-may-do-since-dec-9-2026)). Within that scope the token is the App for one hour. Checks write stays with the control plane, and no token is shown on the board.
- **The host user is the boundary on Hammer.** The agent runs as the same Unix user as the control plane; `.env` is mode 0600 for that user, so a shell command in an agent run can still read it. `.env.runner` removes the key from the agent's environment, not from the file system. T3.2a (container) closes this.

## Approvals (T0.6 acceptance #2)

- [ ] Author
- [ ] Reviewer (not author)

When both are checked, update [0012-public-dogfooding.md](decisions/0012-public-dogfooding.md) and enable T1.13 public weeks.