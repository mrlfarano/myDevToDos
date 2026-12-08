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

## Enforcement matrix

Detailed per-tool-path failure behaviour is tracked in R0.3 (pending). This prototype implements the Claude Code slice from R0.1.

## Residual risk

Public dogfood accepts maintainer-only agent runs on a public repo with container and runtime controls but **without** the egress proxy until T3.2b. Spending caps and maintainer-only `agent:delegate` limit blast radius. See D-11 option B.

## Approvals (T0.6 acceptance #2)

- [ ] Author
- [ ] Reviewer (not author)

When both are checked, update [0012-public-dogfooding.md](decisions/0012-public-dogfooding.md) and enable T1.13 public weeks.