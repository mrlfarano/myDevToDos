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

## Enforcement matrix

Detailed per-tool-path failure behaviour is tracked in R0.3 (pending). This prototype implements the Claude Code slice from R0.1.

What the code enforces today (checked by tests in `packages/control-plane/src/server.test.ts`, `packages/core/src/*.test.ts`, `packages/runner/src/review.test.ts`):

| Path | Control | Test |
| --- | --- | --- |
| Anonymous or wrong-token operator call | 401; 503 when no token is configured | "refuses operator routes without the setup token…" |
| Implementer runner registers as reviewer | 401 with the setup token; 503 when no reviewer token exists | "registers a reviewer only with the reviewer setup token" |
| Run result from a runner that did not claim the run | 403 `run_not_owned` | "…refuses other senders (T1.16)" |
| Verdict for another commit, or without a marker | refused, `verdict.refused` event, gate unchanged | `post-finish.test.ts`, `review.test.ts` |
| One failed CI check beside a passed one | failure, not pending | `gates.test.ts` |
| Manifest callback with unknown `state` | 400, state consumed only on success | "refuses a manifest callback whose state was not recorded…" |
| Token in git remote URL | not present (header through `GIT_CONFIG_*`) | "keeps the installation token out of the remote URL…" |
| Secrets in the agent environment | not present (allowlist) | "passes only the allowlisted variables…" |
| Runner stops heartbeating | run marked `failed` after the lease | `runner-lease.test.ts` |

## Residual risk

Public dogfood accepts maintainer-only agent runs on a public repo with container and runtime controls but **without** the egress proxy until T3.2b. Spending caps and maintainer-only `agent:delegate` limit blast radius. See D-11 option B.

Known open points as of Dec 9, 2026:

- **Hammer has no container or sandbox.** The implementer runs in a git worktree with prepared configuration and a filtered environment, but with full Bash access to the host user's files. The App private key (`.env`) and the maintainer's own credentials are readable by any command the model runs. Until T3.2a runs on a container host, the only acceptable use is the project's own repository with maintainers applying `agent:delegate`.
- **No egress proxy** (T3.2b): the sandbox setting for network is not applied on Hammer; WebFetch and WebSearch are denied at the CLI layer only.
- **Public read-only board.** Issue titles and bodies are public on GitHub anyway; run transcripts are published on the public URL. Transcripts are redacted for token patterns; anything else an agent prints is visible. Switch to tailnet-only with `MDT_PUBLIC_MODE=tailnet scripts/hammer/tailscale-funnel.sh` if that is not acceptable.
- **The callback converter runs `gh` on the host** with the maintainer's login when `MDT_GITHUB_APP_AUTO_CONVERT=1`; the `state` check limits this to registrations started on the host.
- **Evidence for CI comes from a trusted caller** (`/api/v1/gates/ci`, operator token) until T5.4 reads check runs through the App; the gate trusts the producer slug `github-actions`.

## Approvals (T0.6 acceptance #2)

- [ ] Author
- [ ] Reviewer (not author)

When both are checked, update [0012-public-dogfooding.md](decisions/0012-public-dogfooding.md) and enable T1.13 public weeks.