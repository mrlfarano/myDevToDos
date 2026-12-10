# myDevToDos: execution phases and tasks

Dec 8, 2026 · Draft v0.1 · validated once. Findings and the facilitator's checks are in `docs/phases-validation.md`. Not yet revised.

## Sources used

Project files, read in full:

- `docs/PRD.md`, Draft v0.2. Source of truth for scope, priorities and release phases.
- `docs/plan.md`. A proposal from an earlier review, not adopted. Used for context only.
- `docs/plan-validation.md`. A validation of `docs/plan.md`. Sections 2, 3, 6 and "Facilitator's checks" shaped the gap tasks marked `PRD gap` below.
- `README.md`. Empty.

External pages, each opened on Dec 8, 2026. None of the pages shows a publication date, so the read date is the only date available. Version numbers quoted in a page are given where they matter.

| Ref | Page | What it was used to verify |
| --- | --- | --- |
| S1 | [Claude Code: run programmatically (headless)](https://code.claude.com/docs/en/headless) | `claude -p`, `--output-format json` and `stream-json`, `--bare`, `--allowedTools`, `--permission-mode`, `--permission-prompt-tool`, `--permission-prompts none`, `--max-budget-usd`, `--mcp-config`, `--resume` with a session ID or a `.jsonl` transcript path, `total_cost_usd`, SIGTERM and SIGINT behavior |
| S2 | [Claude Code: hooks reference](https://code.claude.com/docs/en/hooks) | `PreToolUse` fires on every tool call and can return `permissionDecision: "deny"`; MCP tools match as `mcp__<server>__<tool>` |
| S3 | [Claude Code: sandboxing](https://code.claude.com/docs/en/sandboxing) | OS sandbox covers Bash, PowerShell and Monitor commands only; bubblewrap and socat on Linux; network through a proxy with `allowedDomains`; `allowUnsandboxedCommands: false`; `failIfUnavailable` |
| S4 | [Claude Code: skills](https://code.claude.com/docs/en/skills) | Project skills load from `.claude/skills/<name>/SKILL.md`; extra directories with `--add-dir`; worktree lookup rules |
| S5 | [Codex: non-interactive mode](https://developers.openai.com/codex/noninteractive) | `codex exec`, `--json` event stream, `--sandbox`, `--full-auto` removed, trusted-project rule, `--ignore-user-config`, `--ignore-rules`, `codex exec resume <SESSION_ID>`, `CODEX_API_KEY`, the advice not to use ChatGPT-managed auth on public or open-source repositories |
| S6 | [Codex: hooks](https://developers.openai.com/codex/hooks) | `PreToolUse` covers shell, unified exec, `apply_patch`, MCP and local function tools but not hosted tools; an error, timeout or malformed response can let the tool run; managed hooks in `requirements.toml` with `allow_managed_hooks_only` |
| S7 | [Codex: sandbox](https://developers.openai.com/codex/concepts/sandboxing) | Modes `read-only`, `workspace-write`, `danger-full-access`; approval policies `on-request` and `never`; bubblewrap on Linux |
| S8 | [Codex: build skills](https://developers.openai.com/codex/skills) | Codex follows the open Agent Skills standard; repository skills load from `.agents/skills`; admin skills from `/etc/codex/skills`; `[[skills.config]]` to disable skills |
| S9 | [Agent Skills specification](https://agentskills.io/specification) | Folder with `SKILL.md`; required `name` (must match folder) and `description`; optional `license`, `compatibility`, `metadata`, experimental `allowed-tools`; no version field; `skills-ref validate` |
| S10 | [MCP specification, latest](https://modelcontextprotocol.io/specification/latest) | JSON-RPC 2.0; stateless requests; extensions including Tasks and Skills over MCP; consent principles |
| S11 | [MCP versioning](https://modelcontextprotocol.io/specification/versioning) | Current version `2026-07-28`; version carried per request in `_meta` and the `MCP-Protocol-Version` header; `server/discover`; handshake-based revisions are `2025-11-25` and earlier |
| S12 | [MCP authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization) | OAuth 2.1; Protected Resource Metadata (RFC 9728) required; Resource Indicators (RFC 8707) required; servers must not accept or pass through tokens issued for other resources; Dynamic Client Registration deprecated in favor of Client ID Metadata Documents |
| S13 | [GitHub REST: check runs](https://docs.github.com/en/rest/checks/runs) | Only GitHub Apps can create check runs; pushes to forked branches are not detected; 50 annotations per request; `GET /repos/{owner}/{repo}/commits/{ref}/check-runs` |
| S14 | [GitHub: about status checks](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/about-status-checks) | Checks versus commit statuses; Actions produces checks; required checks on protected branches; a skipped job reports success and does not block a required check |
| S15 | [GitHub REST: commit statuses](https://docs.github.com/en/rest/commits/statuses) | Users with push access can create statuses; `context` field; combined status; 1,000 statuses per SHA and context |
| S16 | [GitHub: register an app from a manifest](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) | Manifest flow returns app ID, private key and webhook secret; all three steps must finish within one hour |
| S17 | [Slack: Socket Mode](https://docs.slack.dev/apis/events-api/using-socket-mode) | Events and interactivity over a WebSocket with no public request URL; app-level token; Socket Mode apps cannot be listed in the Slack Marketplace |

Not opened by this author: the open-source competitor pages (Vibe Kanban, It's a Plan, Multica) are cited from the facilitator's section of `docs/plan-validation.md`, which itself relies on third-party summaries. The PRD's landscape claims about Linear, Trello and GitHub Agent HQ were not checked. Both are covered by task T0.5.

## How to read this document

- **Phase IDs** are `PH0` to `PH9`. **Task IDs** are `T<phase>.<n>`. **Research tasks** are `R<phase>.<n>`; each has one question and a time box.
- **Requirement IDs** are the PRD's (A1 to G10). A task marked **enabler** is needed for delivery but has no PRD requirement; the reason is given. A task marked **PRD gap** covers something the PRD's own flows need but no requirement lists; each gap is also listed in "Proposed changes to the PRD".
- **Sizes:** `S` is up to 2 engineer-days. `M` is 3 to 5 engineer-days. Nothing is larger; work that would be larger is split.
- **Research status:** `Verified [S#]` means the claim was checked against a source above. `Assumed → R#` means it is unverified and research task R# checks it. `None needed` means the task makes no third-party claim.
- **Terminology.** The PRD uses "role" for two things. In this document an **agent role** is the Core-concepts Role: a named agent configuration (runtime, model, instructions, skills, tool grants). A **member permission** is what a human user may do (G8). The two never share a name.
- **Phase sizes** are sums of task sizes (S as 0.2 to 0.4 engineer-weeks, M as 0.6 to 1.0). They are judgments, not measurements, and exclude calendar time spent waiting on dogfooding or design partners.

## 1. Overview

| Phase | Name | PRD release phase | Goal | Exit criterion (summary) | Requirements completed | Size (engineer-weeks) |
| --- | --- | --- | --- | --- | --- | --- |
| PH0 | Foundations, decisions and research | 0. Prototype | Settle the decisions and verify the runtime facts that later tasks rest on | Blocking decisions recorded, `LICENSE` committed, CI green on a skeleton, all R0 reports filed, threat model approved, teardown published | None (enablers only) | 6 to 10 |
| PH1 | Prototype slice and public dogfood | 0. Prototype | One pipeline, Claude Code on a local runner, PR link, safe enough to run in public | The PRD's release 0 exit: the team builds myDevToDos with myDevToDos for two consecutive weeks, in public on its own repository | None completed; partial A1, A2, A3, B1, B2, B3, B4, B5, B6, E1 | 6 to 11, plus 2 calendar weeks |
| PH2 | MVP core: work graph, board and API | 1. MVP | A tracker good enough for agent work, with the API and CLI parity the PRD demands | A1, A2, A3, A4 and E9 (API, webhooks, CLI) pass their acceptance criteria; performance budget met | A1, A2, A3, A4, E9 (P0 part) | 6 to 10 |
| PH3 | MVP runs: runners, adapters, isolation and steering | 1. MVP | Runs execute on self-hosted runners under both first runtimes, in isolation, and a human can watch and steer them | B1, B2 (Claude Code and Codex), B3 (self-hosted), B4, B5, B6, B7 pass | B1, B2 (P0 part), B3 (P0 part), B4, B5, B6, B7 | 6 to 10 |
| PH4 | MVP governance, skills and MCP | 1. MVP | Agents act under their own identity, inside budgets and tool permissions, with pinned skills and a managed tool path | C1, C2, D1, D2, D3, G1, G2, G3, G4 pass | C1, C2, D1, D2, D3, G1, G2, G3, G4 | 7 to 12 |
| PH5 | MVP evidence, gates and integrations | 1. MVP | "Done" requires passed gates with evidence; GitHub and Slack are wired in | E1, E2, E3 (GitHub Actions), F1, F2, F3 pass; replay benchmark run once | E1, E2, E3 (P0 part), F1, F2, F3 | 6 to 10 |
| PH6 | MVP release and private alpha | 1. MVP | A team installs myDevToDos on its own infrastructure in under 15 minutes and runs the alpha | The PRD's release 1 exit: 5 design-partner teams each run 50 or more agent runs a week on infrastructure they operate; autonomy rate above 30% | G9 | 4 to 7, plus alpha calendar time |
| PH7 | v1 pipeline depth (public beta) | 2. v1 | The full headline flow: plan, build, verify with an independent reviewer, retry, guided review | Listed requirements pass; third-party penetration test complete with criticals fixed; public beta opens | A5, B8, B9, B10, B12, C6, F4, F5, G7; B11 (schedule and GitHub events) | 8 to 13 |
| PH8 | v1 runtimes, skills and MCP breadth | 2. v1 | More runtimes, portable and reviewed skills, a governed tool path with full logs and traces | Listed requirements pass | B2 (P1 part), B3 (P1 part), C3, C4, D4, D5, D6, G5 | 6 to 11 |
| PH9 | v1 tracker breadth, integrations and insight (GA) | 2. v1 | Teams can migrate from another tracker and leads can see cost and quality | The PRD's release 2 exit: rework rate under 5%, three teams fully migrated, weekly active teams at or above target | A6, A7, A8, B11 (alerts), C5, E3 (P1 part), E4, E5, E6, E9 (SDKs), G6, G8 | 11 to 18 |
| — | v2 | 3. v2 | P2 requirements | Set at v1 GA, as the PRD says | Not scheduled | — |

To the MVP (PH0 to PH6) the sum is roughly 41 to 70 engineer-weeks. With the "small team" the PRD assumes, that is many months. See "Proposed changes to the PRD" for a smaller cut.

## 2. Traceability

Every requirement in the PRD, with its PRD priority unchanged. Partial delivery in an earlier phase is shown in brackets.

| Req | Priority | Task IDs | Notes |
| --- | --- | --- | --- |
| A1 | P0 | (T1.3), T2.3, T2.4 | |
| A2 | P0 | (T1.2), T2.5 | |
| A3 | P0 | (T1.2), T2.6 | |
| A4 | P0 | T2.1, T2.2 | Offline edits are in T2.2; see proposed change 6 |
| A5 | P1 | T7.1 | |
| A6 | P1 | T9.1 | |
| A7 | P1 | T9.2 | |
| A8 | P1 | T9.3, T9.4, T9.5, T9.6, T9.7 | |
| A9 | P2 | Not scheduled | P2. Release 3 scope is set at v1 GA |
| B1 | P0 | (T1.4), T3.10 | |
| B2 | P0 (Claude Code, Codex), P1 (others, SDK) | (T1.6), T3.4, T3.5; P1: R8.1, T8.2, T8.3, T8.4 | |
| B3 | P0 (self-hosted), P1 (local machine) | T3.1; P1: (T1.5), T8.1 | The PRD's release 0 uses a local runner, so T1.5 builds a development-grade one early |
| B4 | P0 | (T1.7), T3.2 | |
| B5 | P0 | (T1.9), T3.6 | |
| B6 | P0 | (T1.10), T3.7, T3.8 | Cancel, pause, resume, redirect and takeover all have tasks |
| B7 | P0 | T3.9 | |
| B8 | P1 | T7.2 | |
| B9 | P1 | T7.7 | |
| B10 | P1 | T7.8 | |
| B11 | P1 | T7.9, T9.11 | Alert triggers need E5, so they land in PH9 |
| B12 | P1 | T7.3 | |
| B13 | P2 | Not scheduled | P2 |
| C1 | P0 | T4.7 | |
| C2 | P0 | T4.8 | |
| C3 | P1 | (T4.8), T8.5 | T4.8 already writes skills for the two MVP runtimes, because Codex cannot use a skill otherwise |
| C4 | P1 | T8.6 | |
| C5 | P1 | T9.16 | |
| C6 | P1 | T7.10, T7.11 | |
| C7 | P2 | Not scheduled | P2 |
| D1 | P0 | T4.9, T4.10 | |
| D2 | P0 | T4.11, T4.12 | |
| D3 | P0 | T4.6, T4.13 | Enforcement differs by tool path; see R0.3 and proposed change 3 |
| D4 | P1 | T8.7 | |
| D5 | P1 | T8.8 | |
| D6 | P1 | T8.9 | |
| D7 | P2 | Not scheduled | P2 |
| E1 | P0 | (T1.8), T5.4, T5.5 | |
| E2 | P0 | R5.1, T5.9, T5.10 | |
| E3 | P0 (GitHub Actions), P1 (others) | T5.6; P1: T9.8 | |
| E4 | P1 | T9.9, T9.10 | |
| E5 | P1 | T9.11, T9.12 | |
| E6 | P1 | T9.13 | |
| E7 | P2 | Not scheduled | P2 |
| E8 | P2 | Not scheduled | P2 |
| E9 | P0 (API, webhooks, CLI), P1 (SDKs) | T2.7, T2.8, T2.9, T2.12; P1: T9.14 | T2.12 is GraphQL, because the PRD lists it in E9 and does not exclude it from P0 |
| F1 | P0 | T5.1 | Required approver needs T2.10 |
| F2 | P0 | T5.2 | |
| F3 | P0 | T5.3 | Overrides need T2.10 |
| F4 | P1 | T7.4 | |
| F5 | P1 | T7.5, T7.6 | |
| F6 | P2 | Not scheduled | P2 |
| F7 | P2 | Not scheduled | P2 |
| G1 | P0 | T4.1 | |
| G2 | P0 | T4.2, T4.3 | Depends on the billing-mode research R0.7 |
| G3 | P0 | T4.4 | Depends on R0.7 |
| G4 | P0 | T4.5 | |
| G5 | P1 | T8.10 | |
| G6 | P1 | T9.15 | A minimal metrics report for the MVP exit is T6.5 (PRD gap 5) |
| G7 | P1 | T7.12 | |
| G8 | P1 | T9.17 | A minimal approver permission is T2.10 (PRD gap 2) |
| G9 | P0 | T6.1, T6.2, T6.3 | |
| G10 | P2 | Not scheduled | P2, and conditional on a hosted service. Human login is not deferred with it: see PRD gap 1 |

Gaps that the PRD's flows need but no requirement lists:

| Gap | What is missing | Task IDs |
| --- | --- | --- |
| PRD gap 1 | Human login for a self-hosted, multi-user instance | T1.1, T2.7 (API tokens for humans) |
| PRD gap 2 | A minimal member permission to approve gates and override them, at P0 | T2.10 |
| PRD gap 3 | The Tester agent role used in step 5 of the headline flow | T5.7 |
| PRD gap 4 | "Release recorded" in step 7 of the headline flow | T5.8 |
| PRD gap 5 | Measuring the MVP exit metrics on self-hosted installs (telemetry decision, metrics report) | T0.7, T6.4, T6.5 |
| PRD gap 6 | Cost tracking and hard stops when runtimes run on seat subscriptions instead of API keys | R0.7, T4.3, T4.4 |

## 3. Phases and tasks

---

### PH0 · Foundations, decisions and research

**PRD release phase:** 0. Prototype.

**Goal.** Make the decisions that block code, set up a repository that can legally accept contributions, and turn the runtime and protocol claims that the design rests on into checked facts.

**Entry conditions.** None. This is the first phase.

**Exit criteria.**

1. Decisions D-1, D-2, D-3, D-4, D-5 and D-8 in section 4 are recorded with an owner and a date.
2. A `LICENSE` file is on the default branch before the first commit that adds code.
3. A skeleton service builds and its tests run green in CI on every pull request.
4. Every research task R0.1 to R0.9 has a written report that answers its question, or states that it could not and why.
5. The threat model (T0.6) is approved by two people, one of them not its author.
6. The teardown report (T0.5) is published in the repository.

#### T0.1 · Record the blocking decisions · enabler · S

- **Outcome.** One decision record per decision D-1 to D-12 (section 4), each with the options, the choice or "open", an owner and a date. Records for D-1, D-2, D-3, D-4, D-5 and D-8 are closed.
- **Scope.** In: writing the records, getting the owner's sign-off. Out: the research behind D-5 (R0.6) and D-7 (R0.7), which feed records that close later.
- **Requirements.** Enabler: the PRD lists these as open questions, and tasks below cannot start without answers.
- **Depends on.** None.
- **Acceptance.** Given the decision list in section 4, when a reader opens the decision records, then each of D-1, D-2, D-3, D-4, D-5 and D-8 shows a choice, an owner and a date, and every task in this document that names a decision can find its record.
- **Research.** None needed.
- **Main risk.** D-3 (standalone tracker or agent layer first) changes the scope of PH1 and PH2. If it stays open, PH2 cannot start.

#### T0.2 · Repository baseline for an open-source project · enabler · S

- **Outcome.** `LICENSE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md` with a disclosure contact, a sign-off check (DCO) or CLA bot as decided in D-2, issue and pull request templates, the issue labels the dogfood uses (T1.11), and a short `README.md`.
- **Scope.** In: the files and the repository settings (branch protection on the default branch, required review). Out: a website, a name or trademark search (open question in the PRD; tracked in D-12).
- **Requirements.** Enabler: the repository is public with no license, which means no one may legally reuse or contribute code. The PRD's "open by default" principle needs this first.
- **Depends on.** T0.1 (D-1 hosted tier and D-2 license).
- **Acceptance.**
  1. Given a new pull request without a sign-off (or without a signed CLA, per D-2), when CI runs, then the contribution check fails.
  2. The default branch rejects direct pushes and requires one approving review.
  3. `SECURITY.md` names a contact address or a private reporting channel, and the repository's private vulnerability reporting is on.
- **Research.** None needed.
- **Main risk.** Choosing AGPL with a CLA, or Apache-2.0 with a DCO, is hard to reverse after outside contributions arrive. That is why D-1 comes first.

#### T0.3 · Stack choice and service skeleton · enabler · M

- **Outcome.** A written choice of language, database, event store and durable workflow engine, and a monorepo with a control-plane service, a runner process, a web app and a CLI, each with one health endpoint or command, started together by one `docker compose up`.
- **Scope.** In: the skeleton, local development setup, the choice record (D-5). Out: any product feature.
- **Requirements.** Enabler: every task below needs a codebase. The PRD's architecture asks for an event-sourced work graph and durable orchestration but names no technology.
- **Depends on.** T0.1, R0.6.
- **Acceptance.**
  1. Given a clean machine with Docker, when an engineer runs the documented start command, then all four components report healthy within 5 minutes.
  2. The choice record states how the chosen workflow engine and store fit the one-command install and the under-15-minute install target.
- **Research.** Assumed → R0.6.
- **Main risk.** A workflow engine that needs its own cluster breaks the install target. R0.6 exists to catch that before the choice.

#### T0.4 · CI, test strategy and supply-chain checks · enabler · M

- **Outcome.** CI that runs lint, unit tests, integration tests against a disposable database, a contract-test harness for runtime adapters (used by T3.5), a dependency licence check, a dependency vulnerability scan, secret scanning and an SBOM build. A one-page test strategy names the test levels and what each must cover.
- **Scope.** In: CI configuration, test harness, the strategy page. Out: tests for features not built yet.
- **Requirements.** Enabler: the PRD's security requirement treats skills and servers from git as a supply chain, and the definition of done (section 4) needs a CI that can block merges.
- **Depends on.** T0.3.
- **Acceptance.**
  1. Given a pull request that adds a dependency with a licence on the deny list, when CI runs, then the licence check fails.
  2. Given a pull request that adds a string matching a known credential pattern, when CI runs, then secret scanning fails it.
  3. Each merge to the default branch produces an SBOM file as a build artifact.
- **Research.** None needed.
- **Main risk.** A slow CI. Keep the pull request pipeline under 10 minutes.

#### T0.5 · Competitive teardown, including a do-it-yourself baseline · enabler · M

- **Outcome.** A published report that runs the same five real tasks from this repository through each of: (a) a do-it-yourself baseline made of the vendors' GitHub Actions integrations for Claude Code and Codex, self-hosted Actions runners, branch-protection required status checks and CODEOWNERS; (b) Vibe Kanban; (c) It's a Plan; (d) Multica; (e) Linear's agent features; (f) GitHub Agent HQ. For each, it answers: Can it run on the team's own compute? Can a state transition require evidence? Do skills work across runtimes? Does it support more than one runtime? What does a myDevToDos gate add over a required status check?
- **Scope.** In: hands-on trials where the product can be installed or a trial account exists, reading each open-source project's own repository (including its `LICENSE` file and current maintenance state), and checking the PRD's landscape claims against their sources. Out: commercial pricing analysis.
- **Requirements.** Enabler: the PRD says the open-source survey must happen "before build starts" and the differentiation hypotheses must be validated by a teardown.
- **Depends on.** None.
- **Acceptance.**
  1. The report has one row per product and one column per question above, with every cell filled or marked "could not test" with the reason.
  2. Every factual claim in the report links to a page opened during the teardown, with the date opened.
  3. The report confirms or corrects the facilitator's claims about Vibe Kanban (closure announced April 2026, community maintenance, latest release), It's a Plan (licence, security advisories) and Multica (licence).
  4. The report ends with a one-paragraph answer to: "Which of the PRD's four differentiators does no surveyed product already provide?"
- **Research.** Assumed → this task is the research. Time box: 5 days. Competitor facts in this document come from `docs/plan-validation.md`, not from the projects' own pages.
- **Main risk.** The answer to the last question may be "only evidence gates". That narrows the product, which is the point of doing it now.

#### T0.6 · Threat model before public dogfooding · enabler · M

- **Outcome.** A threat model of the PH1 prototype running on a public repository, with each threat, its likelihood and impact, a mitigation, and the task that implements the mitigation (mostly T1.11).
- **Scope.** In: public issues as untrusted input to an agent with write access; repository-controlled runtime configuration that executes during a run; skills and MCP servers pulled from git; credential exposure to build and test code; GitHub token scope; fork pull requests. Out: the full product's threat model, which T6.6 extends.
- **Requirements.** Enabler: the PRD's security requirement (prompt-injection defenses, sandboxed runs, default-deny egress, secrets never in traces) and its supply-chain risk. The release 0 exit criterion requires running in public, which exposes the prototype to anyone who can open an issue.
- **Depends on.** R0.1, R0.2, R0.8.
- **Acceptance.**
  1. The model lists at least these threats, each with a mitigation and an owning task: prompt injection through issue text and comments; a pull request that adds `.claude/settings.json` hooks or `.mcp.json` servers which then run during a headless Claude Code run [S1]; repository `.codex/` configuration and hooks; a malicious or changed skill; build scripts reading model keys from the environment [S5]; a GitHub token with more scope than the run needs; pushes from forks, which the Checks API does not detect [S13].
  2. Two reviewers, one not the author, approve it in a pull request.
  3. D-11 (public dogfood go or no-go) references the approved model.
- **Research.** Verified [S1] that without `--bare`, `claude -p` runs the project's hooks and connects its `.mcp.json` servers even in an untrusted folder, with no trust dialog. Verified [S5] that `codex exec` loads project configuration and project MCP servers only for trusted projects, and that project MCP servers can run commands outside the sandbox. Verified [S5] that OpenAI advises against job-level API key environment variables where repository code runs.
- **Main risk.** The mitigations may make the prototype too restrictive to be useful in dogfood. Accept that; loosen with evidence.

#### T0.7 · Design-partner pipeline, data terms and baselines · enabler · S

- **Outcome.** A list of at least 20 candidate teams, a written data-sharing agreement template that covers which metrics a partner shares and how (decision D-6), and a script that captures each partner's baseline review latency and merge rate from its GitHub history.
- **Scope.** In: the list, the template, the baseline script. Out: onboarding, which is T6.9. Recruiting itself continues through PH1 to PH5 as ongoing work, not as a task.
- **Requirements.** Enabler and PRD gap 5: the MVP exit criterion names 5 design-partner teams and an autonomy rate, but on self-hosted installs there is no way to see those numbers without the partner's agreement.
- **Depends on.** T0.1.
- **Acceptance.**
  1. The candidate list has at least 20 teams, each with a contact and the runtimes it uses today.
  2. Given read access to a repository, when the baseline script runs, then it outputs the median time from "ready for review" to first review and the share of pull requests merged without a follow-up commit, for the last 90 days.
- **Research.** None needed. The baseline uses the public pull request and review endpoints of the GitHub REST API (assumed stable; standard endpoints).
- **Main risk.** Recruiting is the real critical path to the MVP exit, and it does not shrink with engineering effort.

#### R0.1 · Driving and constraining Claude Code headless · research · S (2 days)

- **Question.** In a headless run, which mechanism lets myDevToDos deny or hold for approval every tool call (shell, file edit, web fetch, MCP) while also preventing repository-controlled hooks and MCP servers from running?
- **Why it matters.** S1 states two facts that pull against each other. Without `--bare`, a run executes the repository's hooks and `.mcp.json` servers. With `--bare`, hooks do not run even when passed with `--settings`, and Agent SDK hook callbacks do not run either. So `PreToolUse` hooks [S2] cannot be the enforcement point in bare mode.
- **Outcome.** A report with a tested configuration for each candidate: (a) `--bare` plus `--settings` permission rules, `--allowedTools`, the Manual permission mode and `--permission-prompt-tool` pointing at a myDevToDos MCP tool; (b) no `--bare`, with the runner stripping repository `.claude/` and `.mcp.json` before the run and supplying hooks through managed settings; (c) the Agent SDK with a `canUseTool` callback. For each: does a deny hold for Bash, Edit, Write, WebFetch and MCP calls; does a held approval wait for minutes without failing; is the sandbox [S3] active with `allowUnsandboxedCommands: false` and `failIfUnavailable`.
- **Also confirm.** The `stream-json` event types the adapter will map; `total_cost_usd` in the final result; `--max-budget-usd` stopping a run; `--resume` with a `.jsonl` path on another machine; SIGINT versus SIGTERM (exit 143) behavior; the Claude Code version tested.
- **Acceptance.** The report includes the exact command line and settings file for the chosen option and a log of one denied call per tool type.
- **Depends on.** None.
- **Research status.** Partly verified [S1, S2, S3]. The behavior of each combination is assumed until tested.
- **Main risk.** No option may cover every tool path. Then D3 must be re-scoped (proposed change 3).

#### R0.2 · Driving and constraining Codex non-interactively · research · S (2 days)

- **Question.** With `codex exec`, which configuration gives a run a writable workspace, no repository-controlled hooks or MCP servers, and a myDevToDos policy hook that can deny or hold each tool call, and what happens when that hook fails?
- **Why it matters.** S6 states that a `PreToolUse` error, timeout or malformed response can let the tool run, that hosted tools such as web search bypass hooks, and that hooks are "a useful guardrail, not a complete enforcement boundary". S5 states project configuration loads only for trusted projects.
- **Outcome.** A report testing: `--sandbox workspace-write`; `--ignore-user-config`; `--ignore-rules`; a runner-level `requirements.toml` with `allow_managed_hooks_only = true` and a managed `PreToolUse` hook; a `PermissionRequest` hook that holds a request for a human answer, and its timeout ceiling; disabling hosted web search; `--json` event types and the `usage` token fields; `codex exec resume <SESSION_ID>` after copying session files to another machine; how to interrupt a running turn; the Codex version tested.
- **Acceptance.** The report shows, for shell, `apply_patch`, MCP and web search, whether a deny held, with logs. It states whether a hook timeout leads to the call running.
- **Depends on.** None.
- **Research status.** Partly verified [S5, S6, S7]. Hold-for-human behavior and session portability are assumed.
- **Main risk.** Fail-open hooks [S6] mean the sandbox and egress policy (T3.2) are the only hard boundary for Codex.

#### R0.3 · Tool-call enforcement matrix · research · S (1 day)

- **Question.** For each tool path (runtime shell, runtime file edit, runtime web access, MCP through the gateway, MCP configured directly, network egress from processes), where can myDevToDos enforce allow, deny and require-approval, and is each enforcement fail-closed?
- **Outcome.** A matrix, one row per tool path and one column per runtime, with the enforcement point (runtime permission system, hook, sandbox, egress proxy, MCP gateway, none) and whether it fails open or closed. It becomes the reference for T4.6 and for the PRD's D3 wording.
- **Acceptance.** Every cell is filled and cites R0.1, R0.2 or a source.
- **Depends on.** R0.1, R0.2.
- **Research status.** Assumed → this task. Built from R0.1 and R0.2.
- **Main risk.** None beyond R0.1 and R0.2.

#### R0.4 · Skill portability across Claude Code and Codex · research · M (3 days)

- **Question.** Does the same Agent Skills folder produce equivalent behavior under Claude Code and Codex when placed where each runtime looks for it, and which fields behave differently?
- **Why it matters.** Both runtimes follow the Agent Skills format [S8, S9], but they look in different places: Claude Code in `.claude/skills/` [S4], Codex in `.agents/skills/` and `/etc/codex/skills` [S8]. The spec's `allowed-tools` field is experimental and support varies [S9]. The spec has no version field [S9], so pinning (C2) must be by git commit.
- **Outcome.** A report running three skills (an implementation plan, a test-first build, a code review) on both runtimes against the same three work items, comparing whether the skill activated, whether its scripts ran, and the outcome. It recommends how T4.8 should place skills and whether to rely on `allowed-tools`.
- **Acceptance.** Results table with 18 runs (3 skills × 3 items × 2 runtimes), each with a transcript link.
- **Depends on.** None.
- **Research status.** Locations and spec verified [S4, S8, S9]. Behavioral equivalence assumed.
- **Main risk.** Implicit activation depends on the description and the runtime's context budget [S8], so results may vary by run. Run each case twice if time allows.

#### R0.5 · MCP version and authorization for the server and the gateway · research · S (2 days)

- **Question.** Which MCP protocol versions do the MCP clients in current Claude Code and Codex speak, and what must the myDevToDos MCP server (D1) and gateway (D2) implement to serve both?
- **Why it matters.** The current version is `2026-07-28`, which carries the version on each request and adds `server/discover`; `2025-11-25` and earlier use a handshake [S11]. Authorization requires Protected Resource Metadata and Resource Indicators, and a server must not accept or pass on tokens issued for other resources [S12]. That last rule means the gateway cannot forward an agent's token upstream: it must be its own resource server and hold separate upstream credentials.
- **Outcome.** A report with the version each client sends, a list of MCP SDKs that support both, the chosen SDK, and a sequence diagram of gateway authorization (agent to gateway, gateway to upstream server).
- **Acceptance.** A recorded session of each runtime calling a test server, showing the protocol version on the wire.
- **Depends on.** None.
- **Research status.** Spec verified [S10, S11, S12]. Client versions assumed.
- **Main risk.** Supporting two protocol generations doubles server test surface.

#### R0.6 · Durable orchestration and event store that fit one install · research · M (3 days)

- **Question.** Which durable workflow engine and event store can run inside a single Docker Compose install on a small server, survive a control-plane restart with runs resuming from a checkpoint, and let a run wait days for a human without holding compute?
- **Outcome.** A comparison of at least three candidates (for example a dedicated workflow engine, a database-backed job queue with an outbox, and a hand-rolled state machine over the event table) on: number of containers, memory at idle, restart-and-resume behavior, operational burden, licence. A recommendation for D-5.
- **Acceptance.** For the recommended option, a spike that kills the control plane mid-run and shows the run resume.
- **Depends on.** None.
- **Research status.** Assumed → this task. No candidate was checked for this document.
- **Main risk.** The best engine for durability may be the worst for the 15-minute install.

#### R0.7 · Cost and budgets under seat subscriptions versus API keys · research · S (1 day)

- **Question.** When Claude Code or Codex runs under a seat subscription login instead of an API key, what cost data does a run report, can a hard budget stop still be enforced, and do the vendors' terms allow those logins on shared runners?
- **Why it matters.** G2 and G3 assume per-run cost in currency. S1 states `total_cost_usd` is a client-side estimate and that bare mode never reads OAuth credentials, so bare mode needs an API key. S5 states `codex exec --json` reports token counts, not currency, and advises not to use ChatGPT-managed auth for public or open-source repositories.
- **Outcome.** A report and a recommendation for D-7. Expected default, to confirm or reject: API keys only at MVP.
- **Acceptance.** The report quotes the relevant vendor terms with links and dates, and shows a sample cost record for each runtime and each auth mode tested.
- **Depends on.** None.
- **Research status.** Partly verified [S1, S5]. Subscription reporting and terms assumed.
- **Main risk.** If many target teams run on subscriptions, G3 hard stops become estimates. That changes a P0 promise.

#### R0.8 · GitHub integration model for self-hosted installs · research · S (2 days)

- **Question.** How does a self-hosted install connect to GitHub with least privilege, publish gate results, and receive events when it sits behind a firewall?
- **Why it matters.** Only GitHub Apps can create check runs [S13]. Users with push access can create commit statuses [S15]. The manifest flow creates an app in one hour, returning its ID, private key and webhook secret [S16]. Pushes to fork branches are not detected by the Checks API [S13]. A skipped job reports success even for required checks [S14].
- **Outcome.** A report recommending: GitHub App via manifest as the default; the permission set; whether gate results publish as a check run or a commit status (D-9); how to receive events without a public URL (polling, a relay, or a tunnel), with measured latency; how fork pull requests are handled.
- **Acceptance.** A spike app created by the manifest flow on a test organization that opens a draft pull request and sets a required check, with the permission list recorded.
- **Depends on.** None.
- **Research status.** Partly verified [S13 to S16]. Webhook delivery to private networks assumed (GitHub delivers webhooks to a reachable URL; not checked for this document).
- **Main risk.** If events need a public URL, the 15-minute install target gets harder for teams behind firewalls.

#### R0.9 · Pause, resume and takeover semantics · research · S (1 day)

- **Question.** What is the smallest reliable definition of pause, resume and local takeover for each runtime?
- **Why it matters.** B6 is P0. S1 shows Claude Code can resume from a session ID or a `.jsonl` transcript path, and that SIGINT ends a turn while SIGTERM (exit 143) leaves it unfinished. S5 shows Codex can resume a session ID and reuses its working directory and sandbox. Neither page documents a "pause" that holds state in memory.
- **Outcome.** A definition per runtime, tested: pause as "end the current turn, checkpoint the branch and transcript, release compute"; resume as "start a new process resuming that session"; takeover as "the branch, the transcript and a handoff note, resumed on the engineer's machine". The report states what does not survive (for example background shell processes).
- **Acceptance.** Logs of a pause, a resume on the same runner and a takeover on a different machine for each runtime.
- **Depends on.** None.
- **Research status.** Claude Code resume verified [S1]; Codex resume verified [S5]. Transcript portability for Codex assumed.
- **Main risk.** Resumed sessions on another machine may reference paths that do not exist there.

---

### PH1 · Prototype slice and public dogfood

**PRD release phase:** 0. Prototype. Scope from the PRD: board, work items, one pipeline, Claude Code adapter on a local runner, GitHub PR link.

**Goal.** The smallest product that lets the team run its own development through myDevToDos, in public, without exposing secrets.

**Entry conditions.** PH0 exit criteria met. D-3 recorded (the board's scope depends on it). D-8 recorded (human login method).

**Exit criteria.**

1. The PRD's release 0 exit: the team builds myDevToDos using myDevToDos for two consecutive weeks, in public on the project's own repository.
2. Checkable form: on every working day of two consecutive weeks, at least one work item in this repository moved through the pipeline with an agent run, and the run log, pull request and cost are visible on the card. A dogfood report (T1.13) lists every item, run, cost and outcome.
3. No threat in the approved threat model (T0.6) is open without its mitigation in place.

#### T1.1 · Human login · PRD gap 1 · M

- **Outcome.** People sign in to a self-hosted instance with the method chosen in D-8 (default proposal: GitHub OAuth, with OIDC as the second provider). Sessions use secure, HTTP-only cookies and expire. The first person to sign in on a fresh install becomes the workspace owner.
- **Scope.** In: sign-in, sign-out, session expiry, the first-owner rule, a list of members. Out: SSO and SCIM (G10, P2), member permissions beyond owner and member (T2.10).
- **Requirements.** PRD gap 1. No requirement covers human authentication; G10 covers only SSO for a hosted service, and the only OAuth in the PRD (D2) is for agents. A self-hosted, multi-user instance needs it.
- **Depends on.** T0.3.
- **Acceptance.**
  1. Given a fresh install, when the first person signs in with GitHub, then they are workspace owner and see an empty board.
  2. Given a signed-in session, when it is idle past the configured lifetime, then the next request redirects to sign-in.
  3. Given an unauthenticated request to any API route, then it returns 401 and no data.
  4. Session tokens never appear in logs (checked by a test that scans log output).
- **Research.** Uses an established OAuth/OIDC library, not custom code. None needed beyond D-8.
- **Main risk.** The GitHub OAuth app and the GitHub App (T1.8) are two registrations. Combine them if R0.8 shows the GitHub App's user authorization covers sign-in.

#### T1.2 · Work item model on an event log · M

- **Outcome.** Work items with title, description, type, priority, labels, assignee (a person or an agent role), parent and sub-items, dependencies, and acceptance criteria as an ordered checklist with stable IDs. Every change is an appended event; current state is a projection of the events.
- **Scope.** In: storage, the event schema, the projection, create, edit and list endpoints used by the UI. Out: sync to other clients (T2.1), offline edits (T2.2).
- **Requirements.** A2 (partial), A3 (partial).
- **Depends on.** T0.3.
- **Acceptance.**
  1. Given an item edited five times, when its event history is replayed into an empty projection, then the result equals the stored current state.
  2. Given an item with three acceptance criteria, each criterion has an ID that does not change when the text changes or the list is reordered.
  3. An event cannot be updated or deleted through any code path (a test attempts both and fails).
- **Research.** None needed.
- **Main risk.** An event schema chosen now is expensive to change later. Version every event type from the first commit.

#### T1.3 · Minimal board · M

- **Outcome.** A web board showing the pipeline's stages as columns, with cards that can be created, opened, dragged between columns and moved with the keyboard.
- **Scope.** In: one board per workspace, drag and drop, arrow-key navigation, a card detail panel. Out: filters, saved views, the command palette (T2.3), offline (T2.2).
- **Requirements.** A1 (partial).
- **Depends on.** T1.1, T1.2, T1.4.
- **Acceptance.**
  1. Given a card in Ready, when a person drags it to Build, then the move persists after a page reload and is recorded as an event attributed to that person.
  2. Given keyboard focus on a card, when the person presses the move shortcut and an arrow key, then the card moves one column.
  3. A board with 200 items renders in under 1 second on the reference machine named in T2.11.
- **Research.** None needed.
- **Main risk.** If D-3 chooses "agent layer first", this board becomes a run queue over GitHub Issues. Rewrite this task's outcome before starting it.

#### T1.4 · Pipeline file, version 0 · enabler · M

- **Outcome.** A documented schema for `mydevtodos.yaml` with stages (name, kind: manual, agent or mixed, the agent role to auto-assign) and agent roles (runtime, model, instructions, skills, tool grants). The control plane loads it from the repository's default branch and rejects invalid files with a line-numbered error.
- **Scope.** In: schema, validation, loading on push, one pipeline per repository. Out: exit gates (T5.1), two-way sync with the UI (later), versioned in-flight runs (T8.6).
- **Requirements.** Enabler for B1, C2, D3 and F1. The PRD's Pipeline and Stage concepts and its "config is code" principle require a file but no requirement specifies it.
- **Depends on.** T1.2.
- **Acceptance.**
  1. Given a file with an unknown stage kind, when it is pushed, then the board shows an error naming the file, line and field, and the previous valid pipeline stays active.
  2. Given a valid file, when it is pushed, then the board's columns match its stages in order within 1 minute.
  3. A JSON Schema for the file is published so editors can validate it.
- **Research.** None needed.
- **Main risk.** The schema will grow in every later phase. Put a `version` key in it from the start.

#### T1.5 · Runner protocol and a local runner · M

- **Outcome.** A runner process that registers with the control plane, receives run assignments, starts an adapter, streams run events back, and reports completion. A local developer machine can run it.
- **Scope.** In: registration with a one-time token, heartbeats, assignment, event upload, reconnect after a network drop. Out: containers and egress policy (T3.2), multiple concurrent runs per runner (T3.1).
- **Requirements.** B3 (partial: the P1 local-machine runner, needed early because the PRD's release 0 names it).
- **Depends on.** T0.3, T1.2.
- **Acceptance.**
  1. Given a registered runner, when a run is assigned, then the runner starts it within 10 seconds and the first event appears on the card.
  2. Given the network drops for 60 seconds mid-run, when it returns, then the runner uploads buffered events in order and none are lost.
  3. A runner token can be revoked; a revoked runner cannot fetch assignments.
- **Research.** None needed.
- **Main risk.** The protocol is the contract every later runner implements. Document it before building on it.

#### T1.6 · Claude Code adapter, version 0 · M

- **Outcome.** An adapter that starts Claude Code headless in the run's workspace with the configuration chosen in R0.1, injects the agent role's instructions, maps `stream-json` events to a common run event schema (step, tool call, message, cost, result), and records the final cost and session ID.
- **Scope.** In: one runtime, one run at a time, the common run event schema (documented, shared with T3.4). Out: skills (T4.8), MCP configuration (T4.11), policy hooks (T4.6), budgets (T4.4).
- **Requirements.** B2 (partial).
- **Depends on.** R0.1, T1.5.
- **Acceptance.**
  1. Given a work item with acceptance criteria, when the adapter runs, then the run log shows each tool call with its name and a summary of its input, and the run ends with a status of succeeded or failed.
  2. The run record stores the session ID and `total_cost_usd` from the final result.
  3. Given the repository contains a `.claude/settings.json` with a hook, when the adapter runs, then that hook does not execute (test with a hook that writes a marker file).
- **Research.** Verified [S1] for flags and output fields. The choice of enforcement configuration comes from R0.1.
- **Main risk.** Event formats change between Claude Code versions [S1 mentions version-specific behavior]. Pin the tested version on the runner.

#### T1.7 · Per-run workspace on a fresh branch · S

- **Outcome.** Each run gets a git worktree on a new branch named after the item and run, removed after the run ends and its branch is pushed.
- **Scope.** In: worktree creation, branch naming, cleanup, refusing to run in a dirty or shared directory. Out: containers, scoped secrets and network policy (T3.2).
- **Requirements.** B4 (partial).
- **Depends on.** T1.5.
- **Acceptance.**
  1. Given two runs on the same repository at once, then each works in its own directory on its own branch and neither sees the other's changes.
  2. After a run ends, its worktree directory no longer exists and its branch exists on the remote.
- **Research.** None needed. Note [S4]: Claude Code searches for skills only up to the worktree root and may fall back to the main checkout's skills; T4.8 must account for that.
- **Main risk.** Leftover worktrees after crashes. Add a cleanup sweep on runner start.

#### T1.8 · GitHub App and draft pull request link · M

- **Outcome.** A GitHub App registered through the manifest flow, installed on this repository, that pushes a run's branch, opens a draft pull request linked to the item, and shows the pull request's state and check results on the card.
- **Scope.** In: manifest registration, installation, pushing with an installation token scoped to the one repository, draft pull request creation, reading check runs for the head commit. Out: reviews, two-way status sync (T5.4, T5.5), gate check publishing (T5.3).
- **Requirements.** E1 (partial).
- **Depends on.** R0.8, T1.6, T1.7.
- **Acceptance.**
  1. Given a finished run with commits, when it completes, then a draft pull request exists whose body links back to the item, and the card links to the pull request.
  2. Given the pull request's checks finish, when the card is opened, then it shows each check's name and conclusion, read from `GET /repos/{owner}/{repo}/commits/{ref}/check-runs` [S13].
  3. The app's installation token is requested per run, scoped to one repository, and never written to the run log.
- **Research.** Verified [S13, S16].
- **Main risk.** The manifest flow's one-hour limit [S16] can fail a slow manual setup. Document a retry path.

#### T1.9 · Run log view, version 0 · S

- **Outcome.** The card shows the run's events as they arrive (steps, tool calls, messages) and the cost so far.
- **Scope.** In: an event tail with live updates. Out: the plan, the diff so far, and current-step display (T3.6).
- **Requirements.** B5 (partial).
- **Depends on.** T1.6.
- **Acceptance.** Given a running run, when a tool call starts, then it appears on the open card within 3 seconds without a page reload.
- **Research.** None needed.
- **Main risk.** Large tool outputs. Truncate in the view and link to the full record.

#### T1.10 · Cancel a run · S

- **Outcome.** A person can cancel a running run from the card. The runtime process stops, the branch keeps whatever was committed, and the card shows "cancelled" with who cancelled it.
- **Scope.** In: cancel only. Out: pause, resume, redirect and takeover (T3.7, T3.8).
- **Requirements.** B6 (partial). Included in the prototype because cancelling is a safety control for public dogfood.
- **Depends on.** T1.6.
- **Acceptance.** Given a running run, when a person presses cancel, then within 10 seconds the runtime process has exited, no further tool calls are recorded, and the cancel event names the person.
- **Research.** Verified [S1]: SIGINT ends the turn; SIGTERM exits with 143 and leaves it unfinished. Use SIGINT first, SIGTERM after a timeout.
- **Main risk.** Child processes started by the agent may outlive the runtime. Kill the process group.

#### T1.11 · Dogfood safety controls · enabler · M

- **Outcome.** The mitigations from T0.6 that apply to the prototype, implemented and tested. At minimum: only items a maintainer labels may enter an agent stage; Build runs receive no secrets except the model key, passed only to the runtime process; network egress from the run is limited to an allowlist; repository-controlled runtime configuration is ignored; skills are referenced by commit SHA.
- **Scope.** In: the controls the threat model assigns to PH1. Out: the full container isolation of T3.2, which supersedes the egress control here.
- **Requirements.** Enabler: the PRD's security requirement and supply-chain risk; required by D-11 before running in public.
- **Depends on.** T0.6, T1.6, T1.7.
- **Acceptance.**
  1. Given an issue opened by a non-maintainer, when it is moved to an agent stage, then no run starts and the card says why.
  2. Given a run, when its commands try to reach a host not on the allowlist, then the connection fails (test with `curl` to a non-allowlisted host).
  3. Given a test script in the repository that prints all environment variables, when it runs inside a Build run, then the model key does not appear in its output.
- **Research.** Verified [S1, S3, S5] for the runtime-specific settings; the egress approach depends on R0.1's tested sandbox configuration.
- **Main risk.** Prompt injection through permitted content (an approved issue quoting attacker text) is not fully preventable. The egress allowlist and missing secrets limit the damage.

#### T1.12 · Gate replay corpus · enabler · M

- **Outcome.** A set of at least 30 historical pull requests from open-source repositories with a known defect (later reverted, or fixed by a follow-up), each stored with the base commit, the work item text and the known defect. Used by T5.11 to measure whether Verify catches bad work.
- **Scope.** In: selection criteria, the corpus, a loader. Out: running it (T5.11).
- **Requirements.** Enabler: the PRD's differentiation hypothesis 2 (gates make agents trustworthy) has no test that works with small live numbers; `docs/plan-validation.md` section 3 identifies this gap.
- **Depends on.** T0.3.
- **Acceptance.** The corpus has at least 30 entries from at least 5 repositories, each with a licence compatible with redistribution, and a loader that checks out each base commit.
- **Research.** None needed.
- **Main risk.** Defects that only show in production are invisible to any gate. Record the defect type so results can be split.

#### T1.13 · Run the public dogfood and report · enabler · S

- **Outcome.** Two consecutive weeks of this project's own work run through the prototype, and a report listing every item, run, outcome, cost, human intervention and incident.
- **Scope.** In: operating the dogfood, collecting data, writing the report. Out: fixing what it finds (feeds PH2 and later).
- **Requirements.** Enabler: the PRD's release 0 exit criterion.
- **Depends on.** T1.1 to T1.11, D-11.
- **Acceptance.** The report meets exit criterion 2 of this phase and lists every security-relevant event, including blocked egress attempts.
- **Research.** None needed.
- **Main risk.** Dogfood tests delegation, not the evidence-gate bet, because gates are not in the PRD's release 0 scope. See proposed change 7.

---

### PH2 · MVP core: work graph, board and API

**PRD release phase:** 1. MVP.

**Goal.** Complete the P0 tracker requirements and expose every human action through an API and a CLI, as the PRD's agent persona requires.

**Entry conditions.** PH1 exit criteria met. D-3 recorded; if D-3 is "agent layer first", replace T2.1 to T2.5 with tasks that sync items from the chosen host before starting.

**Exit criteria.**

1. Every acceptance criterion of T2.1 to T2.12 passes in CI or in a recorded demonstration.
2. The performance harness (T2.11) shows a 5,000-item board loading in under 1 second and p95 interaction latency under 100 ms on the reference setup.
3. Every action available in the web UI is also available through the REST API and the CLI (a parity checklist with no gaps).

#### T2.1 · Real-time sync with optimistic updates · M

- **Outcome.** Clients receive item and board changes in real time. A client applies its own change immediately and reconciles when the server confirms or rejects it.
- **Scope.** In: a sync protocol over the event log, subscription per board, rollback of rejected changes in the UI. Out: offline edits (T2.2).
- **Requirements.** A4 (part).
- **Depends on.** T1.2, T1.3.
- **Acceptance.**
  1. Given two browsers on the same board, when one moves a card, then the other shows the move within 1 second.
  2. Given a change the server rejects (for example, a permission failure), when the rejection arrives, then the client reverts the change and shows the reason.
- **Research.** None needed.
- **Main risk.** Ordering bugs under concurrent edits. Use server-assigned event sequence numbers.

#### T2.2 · Offline edits and conflict handling · M

- **Outcome.** A client that loses its connection keeps accepting edits, queues them, and replays them on reconnect. Conflicting edits to the same field resolve by a documented rule and the person is told.
- **Scope.** In: an offline queue, replay, a conflict rule per field type, a conflict notice. Out: offline agent runs.
- **Requirements.** A4 (part).
- **Depends on.** T2.1.
- **Acceptance.** Given a client offline for 5 minutes with 10 edits, and another client that edited one of the same fields meanwhile, when the first reconnects, then 9 edits apply, the conflicting one follows the documented rule, and a notice names the field.
- **Research.** None needed.
- **Main risk.** Offline edits are costly for little MVP value. See proposed change 6.

#### T2.3 · Board filters, saved views and command palette · M

- **Outcome.** Filters by type, priority, label, assignee (person or agent role), stage and run status; views that save a filter set and share it with the team; a command palette that runs any board action by name.
- **Scope.** In: those three features. Out: list, timeline and run-centric views (A7, T9.2).
- **Requirements.** A1 (part).
- **Depends on.** T1.3, T2.1.
- **Acceptance.**
  1. Given a saved view, when another member opens its link, then they see the same filtered set.
  2. Given the palette is open, when the person types a partial action name and presses Enter, then that action runs on the focused card.
- **Research.** None needed.
- **Main risk.** None notable.

#### T2.4 · Keyboard operation and accessibility pass · M

- **Outcome.** Every board and card action works from the keyboard, focus is always visible, and the web app passes an automated WCAG 2.1 AA check plus a manual screen-reader pass of the main flows.
- **Scope.** In: board, card, run view, sign-in. Out: screens built after PH2, which carry this into the definition of done.
- **Requirements.** A1 (part) and the PRD's accessibility requirement.
- **Depends on.** T2.3.
- **Acceptance.**
  1. An automated accessibility checker reports zero AA violations on the board, card and run pages, run in CI.
  2. A person using only the keyboard can create an item, move it across all stages, and open its run log, recorded in a test script.
- **Research.** None needed.
- **Main risk.** Drag and drop is often inaccessible. The keyboard move from T1.3 is the accessible path.

#### T2.5 · Work items: relationships and agent assignees · M

- **Outcome.** Sub-items, parent links and blocking dependencies visible and editable on the card; an item's assignee can be a person or an agent role; a blocked item shows what blocks it.
- **Scope.** In: these relationships in the UI, API and CLI. Out: automatic dispatch of sub-items (B10, T7.8).
- **Requirements.** A2.
- **Depends on.** T1.2, T2.1.
- **Acceptance.**
  1. Given item X blocked by item Y, when Y is not Done, then X's card shows "blocked by Y", and an attempt to auto-assign X to an agent role does not start a run.
  2. A dependency that would create a cycle is rejected with a message naming the cycle.
- **Research.** None needed.
- **Main risk.** None notable.

#### T2.6 · Acceptance criteria as referenceable checklist items · S

- **Outcome.** Each acceptance criterion can be checked off by a person or an agent, and can be referenced by ID from a gate rule or an evidence record.
- **Scope.** In: check state per criterion with who checked it, references by ID. Out: mapping criteria to proof (F5, T7.5).
- **Requirements.** A3.
- **Depends on.** T1.2.
- **Acceptance.** Given a criterion checked by an agent, then the card shows the agent role that checked it and when, and the API returns it by ID.
- **Research.** None needed.
- **Main risk.** None notable.

#### T2.7 · REST API, version 1 · M

- **Outcome.** A versioned REST API covering items, boards, pipelines, runs and members, described by an OpenAPI document, with personal access tokens for people and scoped tokens for agents.
- **Scope.** In: endpoints for every UI action so far, pagination, error format, rate limits, token creation and revocation. Out: GraphQL (T2.12), SDKs (T9.14).
- **Requirements.** E9 (API), PRD gap 1 (token login for people).
- **Depends on.** T1.1, T2.5.
- **Acceptance.**
  1. The OpenAPI document validates, and a contract test calls every documented endpoint.
  2. Given a revoked token, when it is used, then the API returns 401.
  3. Given a token scoped read-only, when it is used to change an item, then the API returns 403.
- **Research.** None needed.
- **Main risk.** API changes after partners integrate. Mark the version as alpha until PH6.

#### T2.8 · Outbound webhooks · S

- **Outcome.** Admins register webhook URLs for event types (item changed, run started, run finished, gate passed or failed). Deliveries are signed, retried with backoff, and logged.
- **Scope.** In: registration, signing, retry, a delivery log. Out: inbound webhooks from other systems (T5.4).
- **Requirements.** E9 (webhooks).
- **Depends on.** T2.7.
- **Acceptance.** Given a receiver that fails twice and then succeeds, then the delivery log shows three attempts and the receiver gets one valid signature it can verify with the shared secret.
- **Research.** None needed.
- **Main risk.** Server-side request forgery through webhook URLs. Block private address ranges by default.

#### T2.9 · Command-line interface · M

- **Outcome.** A CLI that signs in, lists and edits items, assigns items to agent roles, starts, watches and cancels runs, and answers agent questions.
- **Scope.** In: those commands over the REST API, installable as one binary or package. Out: takeover (T3.8 adds that command).
- **Requirements.** E9 (CLI).
- **Depends on.** T2.7.
- **Acceptance.** Given a signed-in CLI, when a person runs the delegate command on an item, then a run starts and the watch command streams its events until it ends.
- **Research.** None needed.
- **Main risk.** None notable.

#### T2.10 · Minimal member permissions: approver and admin · PRD gap 2 · S

- **Outcome.** Three member permissions: owner, admin and member, plus an "approver" flag per pipeline stage. Only approvers may approve a gate (F1) or override one (F3); only admins may change budgets, connections and agent roles.
- **Scope.** In: these permissions, checked on the server for every route. Out: custom permission sets, teams of permissions, the full G8 model (T9.17).
- **Requirements.** PRD gap 2. F1 needs a "required approver" and F3 logs overrides, but G8 (roles and permissions for humans) is P1, so nothing at P0 says who may approve or override.
- **Depends on.** T1.1, T2.7.
- **Acceptance.**
  1. Given a member without the approver flag on the Review stage, when they call the approve endpoint, then it returns 403 and records the attempt.
  2. Given an admin, when they change a member's permission, then the change is recorded with who made it.
- **Research.** None needed.
- **Main risk.** Naming collision with agent roles. The code and UI must say "member permission", never "role", for this.

#### T2.11 · Performance budget harness · enabler · M

- **Outcome.** A repeatable benchmark that seeds 5,000 items and measures board load time and interaction latency, run in CI on a fixed reference setup, failing when the budget is exceeded.
- **Scope.** In: seed data, the benchmark, the CI job, the reference setup's specification. Out: optimization work, which happens in the tasks that cause regressions.
- **Requirements.** Enabler for the PRD's performance requirement (under 100 ms at p95, 5,000 items in under 1 second).
- **Depends on.** T2.3.
- **Acceptance.** The CI job reports p95 interaction latency and board load time and fails when either exceeds the PRD target.
- **Research.** None needed.
- **Main risk.** CI machines vary. Run the benchmark on a dedicated runner.

#### T2.12 · GraphQL API · M

- **Outcome.** A GraphQL endpoint with the same objects, permissions and tokens as the REST API, with subscriptions for run events.
- **Scope.** In: queries and mutations matching REST, depth and cost limits. Out: anything REST does not offer.
- **Requirements.** E9 (GraphQL). The PRD lists GraphQL in E9 and marks "API" as P0 without excluding it.
- **Depends on.** T2.7.
- **Acceptance.**
  1. For each REST endpoint, a test performs the same operation through GraphQL with the same result and the same permission outcome.
  2. A query over the depth or cost limit is rejected before execution.
- **Research.** None needed.
- **Main risk.** Two API surfaces to maintain. See proposed change 6.

---

### PH3 · MVP runs: runners, adapters, isolation and steering

**PRD release phase:** 1. MVP.

**Goal.** Runs execute on self-hosted runners under Claude Code and Codex, each in an isolated workspace, and a person can watch, steer, pause, cancel, take over and answer questions.

**Entry conditions.** PH2 exit criteria met. R0.1, R0.2, R0.6 and R0.9 reports filed.

**Exit criteria.**

1. Every acceptance criterion of T3.1 to T3.10 passes.
2. The same work item runs to a draft pull request under each runtime on a self-hosted runner, with the same board experience.
3. The adapter contract suite (T3.5) passes against the pinned versions of both runtimes.

#### T3.1 · Self-hosted runner service · M

- **Outcome.** A runner packaged as a container image that a team runs on its own server or CI machine, with a configurable number of concurrent runs, labels for routing (for example `gpu` or `linux`), and graceful drain.
- **Scope.** In: packaging, concurrency, labels, drain, version reporting, an upgrade path. Out: autoscaling.
- **Requirements.** B3 (self-hosted, P0).
- **Depends on.** T1.5.
- **Acceptance.**
  1. Given a runner with concurrency 3 and 5 queued runs, then exactly 3 run at once and the other 2 start as slots free.
  2. Given a drain command, then the runner accepts no new runs and exits after the current ones finish.
  3. Given an agent role that requires label `linux`, then it is only assigned to runners with that label.
- **Research.** None needed.
- **Main risk.** Runner and control-plane version skew. Reject runners older than a minimum version.

#### T3.2 · Run isolation: container, secrets and egress · M

- **Outcome.** Each run executes in its own container with only its worktree mounted, receives only the secrets its agent role grants (passed to the runtime process, not the build environment), and has default-deny network egress with a per-agent-role allowlist.
- **Scope.** In: the container, mounts, secret injection, an egress proxy with an allowlist, the runtime's own sandbox configured as R0.1 and R0.2 recommend. Out: virtual-machine isolation.
- **Requirements.** B4.
- **Depends on.** T1.7, T1.11, T3.1, R0.3.
- **Acceptance.**
  1. Given a run, when a process inside it connects to a host not on its agent role's allowlist, then the connection fails and the attempt is recorded on the run.
  2. Given a run, when a process inside it lists the file system, then no other run's worktree and no host path outside its mounts is visible.
  3. Given a secret granted to agent role A, when a run of agent role B executes, then the secret is not present in its environment or files.
- **Research.** Verified [S3, S7] that both runtimes sandbox commands with bubblewrap on Linux; whether that works inside an unprivileged container is assumed → test in this task (time box 1 day; fall back to container-only isolation if it fails, and record it).
- **Main risk.** Nested sandboxing (runtime sandbox inside a container) may fail on some hosts [S3 and S7 both mention AppArmor and user-namespace issues].

#### T3.3 · Durable run orchestration · M

- **Outcome.** Runs are durable workflows: queued, assigned, running, waiting for a human, paused, finished. They survive a control-plane restart and resume from their last checkpoint, and a run waiting on a human holds no compute.
- **Scope.** In: the run state machine on the engine chosen in D-5, checkpoints, timeouts, recovery after restart. Out: multi-stage handoff (T7.2), retry rules (T7.3).
- **Requirements.** Enabler for B6 and B7, and the PRD's reliability requirement (runs survive control-plane restarts). The PRD's architecture names "durable orchestration".
- **Depends on.** T0.3, T3.1.
- **Acceptance.**
  1. Given 10 runs in progress, when the control plane is killed and restarted, then all 10 reach a final state with no duplicated tool calls recorded.
  2. Given a run waiting for a human for 24 hours, then no runner slot is occupied during the wait.
- **Research.** Assumed → R0.6.
- **Main risk.** A run's runtime process cannot be checkpointed mid-turn. Checkpoints are at turn boundaries, as R0.9 defines.

#### T3.4 · Codex adapter · M

- **Outcome.** An adapter that runs `codex exec` with the configuration chosen in R0.2, maps its `--json` events (thread, turn, item, error) to the common run event schema, and records token usage and the session ID.
- **Scope.** In: the same features as the Claude Code adapter at that point. Out: the Codex GitHub Action (not used; runners are the team's own).
- **Requirements.** B2 (Codex, P0).
- **Depends on.** R0.2, T1.6, T3.2.
- **Acceptance.**
  1. Given the same work item used to test the Claude Code adapter, when it runs under Codex, then the board shows the same kinds of events (steps, tool calls, messages, cost) and opens a draft pull request.
  2. Given a repository with a `.codex/` configuration that adds an MCP server, when the adapter runs, then that server is not started.
- **Research.** Verified [S5] for `codex exec`, `--json`, `--sandbox`, trust and resume. Hook behavior from R0.2.
- **Main risk.** Codex reports tokens, not currency [S5]. Cost needs a price table (T4.3).

#### T3.5 · Adapter contract tests, run nightly · enabler · M

- **Outcome.** A shared contract test suite that every adapter must pass (start, stream events, tool call recorded, deny honored, cancel, pause, resume, cost recorded), run on each pull request against pinned runtime versions and nightly against the latest releases, alerting on failure.
- **Scope.** In: the suite, both adapters, the nightly job. Out: adapters for other runtimes (they adopt the suite in PH8).
- **Requirements.** Enabler for B2: the PRD's "runtime churn" risk names "contract tests per runtime" as the mitigation.
- **Depends on.** T0.4, T3.4.
- **Acceptance.** Given a new runtime release that changes an event field, when the nightly job runs, then it fails and names the failing contract.
- **Research.** None needed.
- **Main risk.** Nightly runs cost model tokens. Use a small, cheap model and short tasks.

#### T3.6 · Live run view, complete · M

- **Outcome.** The run view shows the agent's plan, the current step, each tool call, the diff so far against the base branch, and the cost so far.
- **Scope.** In: those five elements, updated live. Out: side-by-side comparison of parallel runs (T7.7).
- **Requirements.** B5.
- **Depends on.** T1.9, T3.4.
- **Acceptance.**
  1. Given a running run that has edited two files, when the view is open, then the diff panel shows both files' changes within 5 seconds of each edit.
  2. Given a run under either runtime, then the cost so far is shown and updates at least once per turn.
- **Research.** None needed.
- **Main risk.** The "plan" is not a standard event in either runtime. Derive it from plan-update items where available (Codex emits plan updates [S5]) and from the first agent message otherwise.

#### T3.7 · Steer a run: redirect, pause and resume · M

- **Outcome.** A person can post a comment that redirects the run at its next turn, pause a run (end the current turn, checkpoint, release the runner), and resume it later on any runner with the same labels.
- **Scope.** In: redirect, pause and resume as R0.9 defines them, for both runtimes. Out: takeover (T3.8), cancel (done in T1.10, extended here to Codex).
- **Requirements.** B6.
- **Depends on.** R0.9, T3.3, T3.4.
- **Acceptance.**
  1. Given a running run, when a person posts a redirect comment, then the next turn's prompt includes the comment and the run log marks where it was applied.
  2. Given a paused run, then its runner slot is free; when resumed, then the run continues the same session and branch.
  3. Cancel works for Codex runs with the same acceptance as T1.10.
- **Research.** Verified [S1, S5] that both runtimes resume a session by ID. Behavior across runners from R0.9.
- **Main risk.** A pause during a long shell command loses that command. Document it in the UI.

#### T3.8 · Take over a run locally · M

- **Outcome.** A CLI command fetches a run's branch, transcript and an automatically written handoff note, and starts the run's runtime on the engineer's machine resuming that session. The card shows that a person took over.
- **Scope.** In: takeover as "branch plus transcript plus handoff note", for both runtimes. Out: moving a live process between machines.
- **Requirements.** B6.
- **Depends on.** R0.9, T2.9, T3.7.
- **Acceptance.**
  1. Given a paused run, when an engineer runs the takeover command, then their machine has the branch checked out and the runtime opens with the run's history.
  2. The card shows the person who took over and stops expecting agent events.
- **Research.** Verified [S1] that Claude Code can resume from a `.jsonl` transcript path. Codex transcript portability assumed → R0.9.
- **Main risk.** Transcripts can contain secrets printed by tools. Scrub before download, using the same redaction as traces.

#### T3.9 · Agent asks a human · M

- **Outcome.** An agent can ask a blocking question through a myDevToDos tool. The question appears on the card and in the asker's team inbox; the run waits without holding compute; when a person answers, the run resumes with the answer.
- **Scope.** In: the tool, the inbox, notification in the web app, resume on answer, a timeout rule. Out: Slack delivery (T5.10).
- **Requirements.** B7.
- **Depends on.** T3.3, T3.7.
- **Acceptance.**
  1. Given a run that calls the ask tool, then within 5 seconds the card shows the question and the run's status is "waiting for answer".
  2. Given an answer posted 2 hours later, then the run resumes in the same session and its next turn includes the answer.
- **Research.** Assumed: exposed as an MCP tool served by the D1 server; the earliest version runs before T4.9, so build it as the first tool of that server.
- **Main risk.** Agents asking too often. Record question counts per agent role for later tuning.

#### T3.10 · Assign to an agent role, or auto-assign on stage entry · S

- **Outcome.** A person can assign an item to an agent role, and a stage configured with an agent role starts a run when an item enters it.
- **Scope.** In: manual assignment, auto-assignment, the blocking rule from T2.5, the maintainer-label rule from T1.11. Out: triggers from outside events (T7.9).
- **Requirements.** B1.
- **Depends on.** T1.4, T2.5, T3.1.
- **Acceptance.** Given a stage with agent role "Implementer", when an unblocked, labelled item enters it, then a run of that agent role starts within 30 seconds on a self-hosted runner (the PRD's run-start target).
- **Research.** None needed.
- **Main risk.** None notable.

---

### PH4 · MVP governance, skills and MCP

**PRD release phase:** 1. MVP.

**Goal.** Agents act under their own identities, within budgets and tool permissions, using pinned skills and a managed tool path, and every action is audited.

**Entry conditions.** PH3 exit criteria met. R0.3, R0.4, R0.5 and R0.7 reports filed. D-7 (API keys or subscriptions) recorded.

**Exit criteria.**

1. Every acceptance criterion of T4.1 to T4.13 passes.
2. The enforcement matrix from R0.3 is published in the docs, with each row marked "enforced", "best effort" or "not enforced".

#### T4.1 · Agent identities with their own credentials · M

- **Outcome.** Each agent role acts under its own identity in myDevToDos and on GitHub (commits and pull requests attributed to the agent, through the GitHub App), never with a person's token. Credentials are short-lived and scoped to one run and one repository.
- **Scope.** In: agent identities, per-run credential minting, commit attribution with the delegating person named in the commit trailer. Out: identities on other code hosts (PH9).
- **Requirements.** G1.
- **Depends on.** T1.8, T3.3.
- **Acceptance.**
  1. Given a finished run, then its commits on GitHub are authored by the agent identity and include a trailer naming the person who delegated it.
  2. Given a run's credentials, when they are used after the run ends, then they are rejected.
- **Research.** Verified [S16] that a GitHub App holds its own private key; per-run installation tokens assumed scoped by repository (standard GitHub App behavior, not checked for this document; confirm in R0.8's spike).
- **Main risk.** Commit attribution rules differ between bots and users on GitHub. Test with branch protection rules that require signed commits.

#### T4.2 · Bring-your-own model keys · S

- **Outcome.** Admins store model provider keys per workspace or team, encrypted at rest; a run receives only the key its agent role uses, injected into the runtime process only.
- **Scope.** In: storage, encryption, selection per agent role, rotation. Out: a managed secrets backend integration (later).
- **Requirements.** G2 (keys).
- **Depends on.** T3.2, T2.10.
- **Acceptance.**
  1. A stored key never appears in API responses, logs or traces after it is saved (tests scan all three).
  2. Given a rotated key, the next run uses the new key and running runs are unaffected.
- **Research.** None needed.
- **Main risk.** None beyond secret handling.

#### T4.3 · Per-run cost in tokens and currency · M

- **Outcome.** Every run records tokens in and out per model and a currency cost, computed from a price table the admin can edit, with the source of each figure recorded (runtime-reported estimate or computed from tokens).
- **Scope.** In: cost capture for both runtimes, the price table, per-run and per-item totals. Out: dashboards (G6, T9.15).
- **Requirements.** G2 (cost tracking), PRD gap 6.
- **Depends on.** R0.7, T3.4.
- **Acceptance.**
  1. Given a Claude Code run, then its cost record contains `total_cost_usd` from the runtime and is labelled "runtime estimate" [S1].
  2. Given a Codex run, then its cost record contains token counts from the `turn.completed` usage fields and a currency figure computed from the price table [S5].
  3. Given a run whose runtime reports no usage (for example a subscription login, if D-7 allows it), then the record says "cost unknown", never zero.
- **Research.** Verified [S1, S5] for the reported fields. Price-table currency accuracy assumed.
- **Main risk.** Both figures are estimates that can differ from the bill [S1]. Say so in the UI.

#### T4.4 · Budgets and hard stops · M

- **Outcome.** Admins set spend limits per workspace, team, agent role and work item. A run that would exceed any limit stops, and new runs under an exhausted limit do not start.
- **Scope.** In: limits, enforcement at run start and during the run, a pre-run estimate, an alert at 80%. Out: forecasting.
- **Requirements.** G3.
- **Depends on.** T4.3.
- **Acceptance.**
  1. Given an item budget of $1.00, when a Claude Code run on it starts, then it is launched with a per-run cap no higher than the remaining budget (`--max-budget-usd` [S1]), and it stops when the cap is reached.
  2. Given a Codex run, when its computed cost crosses the remaining budget, then the control plane cancels it within one turn.
  3. Given an exhausted team budget, when an item enters an agent stage, then no run starts and the card says which budget is exhausted.
- **Research.** Verified [S1] for `--max-budget-usd`. Codex has no equivalent flag in the pages read; enforcement by cancelling after a turn is assumed adequate → confirm in R0.2.
- **Main risk.** "Hard stop" for Codex is per turn, not per token. A single long turn can overshoot.

#### T4.5 · Append-only audit log · M

- **Outcome.** Every agent action and policy decision (tool call allowed or denied, gate result, override, budget stop, permission change) is written to an append-only log with actor, time, run and reason, exportable as JSON Lines.
- **Scope.** In: the log, its export, a tamper-evidence hash chain. Out: retention controls (later), streaming to a SIEM.
- **Requirements.** G4, and the PRD's compliance requirement (audit log export).
- **Depends on.** T1.2, T3.3.
- **Acceptance.**
  1. No code path updates or deletes an audit record (a test tries).
  2. Given an exported log with one record altered, when the verify command runs, then it reports the first altered record.
- **Research.** None needed.
- **Main risk.** Volume from tool-call logging. Store full arguments in D5's log (T8.8); keep the audit record small.

#### T4.6 · Tool permissions per agent role and stage · M

- **Outcome.** The pipeline file grants each agent role and stage a list of tools as allow, deny or require-approval. The control plane turns this into each runtime's enforcement configuration (from R0.1 and R0.2) and into gateway rules (T4.11). Every decision is audited.
- **Scope.** In: the grant syntax, compiling it per runtime, logging decisions, the documented enforcement matrix. Out: the approval flow itself (T4.13).
- **Requirements.** D3.
- **Depends on.** R0.3, T1.4, T3.4, T4.5.
- **Acceptance.**
  1. Given an agent role that denies `Bash(git push*)`, when a run under either runtime tries `git push`, then the call is blocked and an audit record names the rule.
  2. Given a deny on an MCP tool, when a run calls it, then it is blocked in the runtime and at the gateway.
  3. The docs page lists each tool path and whether its enforcement is fail-closed, from R0.3.
- **Research.** Verified [S2, S6] that both runtimes can deny tool calls in `PreToolUse` hooks; Codex hooks can fail open [S6]; Claude Code hooks do not run in bare mode [S1]. The working configuration comes from R0.1 and R0.2.
- **Main risk.** The PRD says policy is "evaluated before each tool call". For Codex hosted tools and fail-open hooks, it is not. See proposed change 3.

#### T4.7 · Git-backed skill registry · M

- **Outcome.** Admins add skills from git repositories. Each skill is a folder in the Agent Skills format, validated on import, and stored with its source repository URL, commit SHA and a content hash.
- **Scope.** In: import, validation against the spec, listing, provenance record, re-import of a newer commit as a new version. Out: review and dry run of skill changes (C4, T8.6), sharing across workspaces (C7).
- **Requirements.** C1.
- **Depends on.** T2.7.
- **Acceptance.**
  1. Given a skill whose `name` does not match its folder, when imported, then it is rejected with the spec rule quoted [S9].
  2. Every stored skill version shows the repository URL and the full commit SHA it came from.
  3. Given the source repository later changes the skill, then the stored version is unchanged until an admin imports the new commit.
- **Research.** Verified [S9] for the format and validation rules.
- **Main risk.** Skills include scripts [S9]. Import must never execute them.

#### T4.8 · Bind and pin skills; materialize for each runtime · M

- **Outcome.** Agent roles and stages bind skill versions by commit SHA. At run start, the runner writes each bound skill into the locations the runtime reads, and removes repository skills the run is not allowed to use.
- **Scope.** In: binding, pinning, materialization into `.claude/skills/` for Claude Code [S4] and `.agents/skills/` for Codex [S8], handling of repository-provided skills per the threat model. Out: runtimes other than the two MVP ones (C3, T8.5).
- **Requirements.** C2. Partly delivers C3 for the two MVP runtimes, because Codex cannot use a skill unless it is in its own folder.
- **Depends on.** R0.4, T4.7, T3.2.
- **Acceptance.**
  1. Given an agent role bound to skill S at SHA X, when a run starts under either runtime, then the run's workspace contains S exactly as stored at X (content hash matches).
  2. Given a repository that contains its own unbound skill, when a run starts, then that skill is not available to the run (unless the pipeline allows repository skills).
  3. Changing a binding affects only runs that start after the change.
- **Research.** Verified [S4, S8, S9] for locations and format; behavior across runtimes from R0.4. Note [S4]: in a git worktree without its own `.claude/skills`, Claude Code may load the main checkout's skills; materialization must account for that.
- **Main risk.** Pinning by SHA is the PRD's security control for C2; any path that loads a skill from elsewhere defeats it.

#### T4.9 · myDevToDos MCP server: work tools · M

- **Outcome.** An MCP server exposing board, item and run actions as tools (read item, list items, create and edit items, post plan, check a criterion, attach evidence, ask a human), using the same permissions as the API.
- **Scope.** In: those tools, protocol versions chosen in R0.5, authentication with agent or personal tokens. Out: policy and admin tools and scoped modes (T4.10).
- **Requirements.** D1 (part).
- **Depends on.** R0.5, T2.7, T3.9.
- **Acceptance.**
  1. Given each tool, a contract test calls it through an MCP client using each protocol version chosen in R0.5 and gets the same result as the equivalent API call.
  2. Given a token without write permission, when a write tool is called, then it returns an error and makes no change.
- **Research.** Verified [S10, S11] for the protocol; client versions from R0.5.
- **Main risk.** Tool descriptions are untrusted text from the client's view [S10]. Keep them factual and short.

#### T4.10 · MCP server: policy tools and scoped modes · M

- **Outcome.** The MCP server adds policy and admin tools (read pipeline, read budgets, read and propose permission changes) and offers read-only and scoped modes, where a connection sees only the tools and items its scope allows.
- **Scope.** In: read-only mode, scoping by team, project or item, policy tools. Out: catalog of other servers (D4).
- **Requirements.** D1 (part).
- **Depends on.** T4.9, T4.6.
- **Acceptance.**
  1. Given a read-only connection, when it lists tools, then no write tool appears.
  2. Given a connection scoped to item X, when it reads item Y, then it gets a not-found error.
- **Research.** None beyond R0.5.
- **Main risk.** None notable.

#### T4.11 · MCP gateway: registration, routing and logging · M

- **Outcome.** Admins register remote and local MCP servers once. Runs reach them only through the gateway, which applies tool permissions, records each call in the audit log, and gives each run its own short-lived gateway credential.
- **Scope.** In: registration, the proxy for both protocol generations from R0.5, per-run credentials, permission checks, audit records, runtime configuration pointing at the gateway (`--mcp-config` for Claude Code [S1]). Out: upstream OAuth (T4.12), full argument logging with redaction (D5, T8.8).
- **Requirements.** D2 (part).
- **Depends on.** R0.5, T4.6, T4.5.
- **Acceptance.**
  1. Given a registered server, when a run calls one of its tools, then the call passes through the gateway and an audit record names the run, tool and decision.
  2. Given a run that ended, when its gateway credential is used, then the gateway rejects it.
  3. Given an agent role's MCP configuration, then it contains no upstream server credential.
- **Research.** Verified [S12] that an MCP server must not accept or pass through tokens issued for other resources, so the gateway holds upstream credentials itself.
- **Main risk.** Local (stdio) MCP servers run on the runner. The gateway must start them inside the run's isolation, not on the control plane.

#### T4.12 · MCP gateway: managed OAuth to upstream servers · M

- **Outcome.** The gateway completes OAuth with upstream MCP servers on an admin's behalf (Protected Resource Metadata discovery, Resource Indicators, PKCE), stores the tokens, refreshes them, and uses them only for calls the policy allows.
- **Scope.** In: the authorization flow per the spec, Client ID Metadata Documents with Dynamic Client Registration as fallback, token storage and refresh, revocation. Out: enterprise-managed authorization through an identity provider (D7, P2).
- **Requirements.** D2 (part).
- **Depends on.** T4.11.
- **Acceptance.**
  1. Given an upstream server that requires OAuth, when an admin connects it, then the gateway discovers the authorization server through Protected Resource Metadata and requests a token with the server's canonical URI as the `resource` parameter [S12].
  2. Given an expired upstream token, when a run calls the server, then the gateway refreshes it without the run seeing the token.
- **Research.** Verified [S12].
- **Main risk.** Upstream servers implement the spec unevenly. Test against at least three real servers.

#### T4.13 · Require-approval tool calls · M

- **Outcome.** A tool marked "require approval" pauses the run and asks an approver on the card; the run continues if approved and receives a denial if not.
- **Scope.** In: approval requests from the runtimes' permission mechanisms (Claude Code's permission prompt tool or equivalent from R0.1; Codex `PermissionRequest` hook from R0.2) and from the gateway; timeouts; audit records. Out: Slack approval (T5.10).
- **Requirements.** D3 (approval).
- **Depends on.** T4.6, T3.9, T2.10.
- **Acceptance.**
  1. Given a tool marked require-approval, when a run calls it, then the card shows the call and its arguments and the run waits.
  2. Given an approver denies it, then the run receives a denial message and the audit log records who denied it.
  3. Given no answer within the configured timeout, then the call is denied, not allowed.
- **Research.** Assumed that a runtime can hold a permission request for minutes → R0.1, R0.2. If not, the run is paused (T3.7) and resumed after the answer.
- **Main risk.** Codex hooks that time out may let the call run [S6]. The timeout must be set above the approval timeout, or the call routed through the pause path.

---

### PH5 · MVP evidence, gates and integrations

**PRD release phase:** 1. MVP.

**Goal.** A card cannot reach Done without passed gates and attached evidence; GitHub and Slack are integrated.

**Entry conditions.** PH4 exit criteria met. D-9 (where gates are enforced) recorded.

**Exit criteria.**

1. Every acceptance criterion of R5.1 and T5.1 to T5.11 passes.
2. The headline flow from the PRD runs end to end on this repository with gates, using the default pipeline template (T5.7).
3. The replay benchmark (T5.11) has been run once and its result published.

#### R5.1 · Slack app model for self-hosted installs · research · S (1 day)

- **Question.** Which Slack app setup lets a self-hosted install receive events and button clicks without a public URL, and which scopes does "create from a thread, post run updates, approve" need?
- **Outcome.** A report recommending Socket Mode or HTTP, the scopes, and how a team creates the app (for example from an app manifest).
- **Acceptance.** A spike app in a test workspace that receives a message shortcut and a button click on a self-hosted install with no inbound port open.
- **Depends on.** None.
- **Research status.** Verified [S17] that Socket Mode uses a WebSocket with an app-level token and needs no public URL, and that Socket Mode apps cannot be listed in the Slack Marketplace. Scopes and app-manifest creation assumed.
- **Main risk.** None serious for self-hosting; Marketplace listing does not matter for this product.

#### T5.1 · Exit gates per stage · M

- **Outcome.** The pipeline file defines exit gates per stage: required checks (by name), required evidence types, and required approver (a member with the approver flag). The control plane evaluates them on every relevant event and shows each gate's status on the card.
- **Scope.** In: gate syntax, evaluation, status display. Out: Done enforcement and overrides (T5.3).
- **Requirements.** F1.
- **Depends on.** T1.4, T2.10, T5.6.
- **Acceptance.**
  1. Given a stage requiring check `test` and evidence type `test-report`, when `test` passes but no report is attached, then the gate shows "evidence missing: test-report".
  2. Given a required check whose job was skipped, then the gate treats it as not passed unless the pipeline says skipped is acceptable, because GitHub reports a skipped job as success [S14].
- **Research.** Verified [S14].
- **Main risk.** Teams will want gates to read many evidence types. Start with checks, a test report, a diff summary, a preview link and a reviewer verdict.

#### T5.2 · Evidence model and evidence panel · M

- **Outcome.** Evidence records (test results, diff summary, preview link, screenshots, reviewer verdict, logs) attached to an item by runs, CI or people, each with its source and time, shown in a panel on the card.
- **Scope.** In: the evidence model, attaching through API and MCP, the panel. Out: mapping evidence to criteria (F5, T7.5).
- **Requirements.** F2.
- **Depends on.** T4.9, T2.6.
- **Acceptance.**
  1. Given a run attaches a test report through the MCP tool, then the panel shows it with the run and agent role that attached it.
  2. A person can verify any evidence item's source in one click (link to the CI run, commit or file).
- **Research.** None needed.
- **Main risk.** Agent-attached evidence can be wrong or fabricated. The panel must show who attached each item, and gates should prefer evidence from CI over evidence from the implementing run.

#### T5.3 · Done requires passed gates; overrides logged; gate check on GitHub · M

- **Outcome.** A card cannot enter Done unless its gates pass. An approver can override with a written reason, which is audited. The gate result is published to GitHub as a single check named `mydevtodos/gates` so branch protection can require it.
- **Scope.** In: enforcement in the control plane, override with reason, publishing a check run (GitHub App [S13]) or commit status [S15] as decided in D-9. Out: auto-merge (F7, P2).
- **Requirements.** F3.
- **Depends on.** T5.1, T2.10, T4.5, R0.8.
- **Acceptance.**
  1. Given a card with a failing gate, when anyone moves it to Done, then the move is rejected with the failing gate named.
  2. Given an approver overrides with a reason, then the card enters Done and the audit log records the approver, the gate and the reason.
  3. Given a repository requiring `mydevtodos/gates`, when gates fail, then GitHub blocks the merge.
- **Research.** Verified [S13, S14, S15].
- **Main risk.** Fork pull requests: the Checks API does not detect pushes to fork branches [S13]. Decide whether forks are supported at MVP (proposal: no).

#### T5.4 · GitHub inbound: repositories, pull requests, checks and reviews · M

- **Outcome.** The control plane keeps current state of linked repositories, branches, pull requests, check runs and reviews, through webhooks or polling as R0.8 recommends.
- **Scope.** In: event intake, deduplication, catching up after downtime. Out: changes written back to GitHub (T5.5).
- **Requirements.** E1 (part).
- **Depends on.** R0.8, T1.8.
- **Acceptance.**
  1. Given a review submitted on a linked pull request, then the card shows the reviewer and verdict within 1 minute (webhooks) or the documented polling interval.
  2. Given the control plane down for an hour, when it restarts, then it catches up on all pull request events from that hour.
- **Research.** Verified [S13]; event delivery mode from R0.8.
- **Main risk.** GitHub API rate limits when polling. Use conditional requests.

#### T5.5 · GitHub outbound: two-way status sync · M

- **Outcome.** Item state and pull request state stay consistent: moving a card to Review marks the draft ready for review; a merged pull request moves the card forward; a closed pull request returns the card to its previous stage; card links and gate status appear in the pull request.
- **Scope.** In: the mapping rules, conflict rules, a sync log. Out: syncing GitHub Issues as work items (A8, T9.4).
- **Requirements.** E1 (part).
- **Depends on.** T5.4.
- **Acceptance.** Given a card moved to Review, then the linked draft pull request becomes ready for review within 1 minute; given that pull request is merged, then the card moves to the stage after Review.
- **Research.** None beyond R0.8.
- **Main risk.** Loops between the two directions. Tag every write with its origin and ignore echoes.

#### T5.6 · GitHub Actions results as evidence · M

- **Outcome.** Check runs from GitHub Actions on a pull request's head commit become evidence on the card, with the conclusion, a link and, where present, test summaries and annotations. Deployment status from GitHub deployments is recorded the same way.
- **Scope.** In: reading check runs and deployments, mapping conclusions, re-requesting a failed check where allowed. Out: other CI systems (E3 P1, T9.8).
- **Requirements.** E3 (GitHub Actions, P0).
- **Depends on.** T5.4, T5.2.
- **Acceptance.**
  1. Given a workflow with a failing job, then the card's evidence panel shows that check with conclusion `failure` and a link to its log.
  2. Given a job concluded `skipped`, `neutral` or `stale`, then the evidence shows that conclusion, not "success" [S14].
- **Research.** Verified [S13, S14]. Reading GitHub deployments is assumed standard → confirm in R0.8.
- **Main risk.** Many workflows produce no test summary. Fall back to the conclusion and link.

#### T5.7 · Default pipeline template with a Tester agent role · PRD gap 3 · M

- **Outcome.** A default `mydevtodos.yaml` template matching the PRD's headline flow: Ready (Planner), Build (Implementer), Verify (Reviewer and Tester), Review (human), Done, with gates on Verify and Review. The Tester agent role runs the project's tests and attaches the results as evidence.
- **Scope.** In: the template, four agent role definitions with minimal instructions, the Tester's evidence output. Out: the starter skill library (C6, T7.10 and T7.11), stage-to-stage handoff notes (B8, T7.2).
- **Requirements.** PRD gap 3. Step 5 of the headline flow uses a Tester role, but no requirement defines it; it is only an example in Core concepts. This task uses B1, F1 and F2 to provide it.
- **Depends on.** T5.1, T5.2, T3.10.
- **Acceptance.** Given a new repository initialized with the template, when an item enters Ready, then it passes through Planner, Implementer, Reviewer and Tester runs, and arrives in Review with a test report and a reviewer verdict in its evidence panel.
- **Research.** None needed.
- **Main risk.** Without B8's handoff notes, each stage starts from the item and the branch only. Acceptable for MVP, but weaker than the PRD's flow.

#### T5.8 · Release recorded on Done · PRD gap 4 · S

- **Outcome.** When a card enters Done, the control plane records the merge commit, the pull request, and the first deployment or release (GitHub deployment or tag) that contains the commit, and shows it on the card.
- **Scope.** In: merge commit and the first matching deployment or release tag. Out: release notes (C6 skill), deploy systems other than GitHub (E3 P1).
- **Requirements.** PRD gap 4. Step 7 of the headline flow says "the item moves to Done with the release recorded", but no requirement covers it.
- **Depends on.** T5.5, T5.6.
- **Acceptance.** Given a merged pull request later deployed through a GitHub deployment, then the card shows the merge commit and the deployment's environment and time.
- **Research.** Assumed that GitHub deployments and releases expose the commit SHA (standard; not checked for this document) → confirm in R0.8.
- **Main risk.** Many teams deploy outside GitHub. Record "not deployed through a known system" rather than guessing.

#### T5.9 · Slack: create and delegate from a thread · M

- **Outcome.** From a Slack message, a person can create a work item that links back to the thread, and optionally assign it to an agent role in the same step.
- **Scope.** In: the Slack app from R5.1, a message shortcut, linking Slack users to myDevToDos members. Out: run updates and approvals (T5.10).
- **Requirements.** E2 (part).
- **Depends on.** R5.1, T3.10.
- **Acceptance.** Given a Slack thread, when a linked member uses the shortcut and picks an agent role, then an item exists with the thread text and link, and a run starts if the item passes the readiness and label rules.
- **Research.** Verified [S17] for Socket Mode; scopes from R5.1.
- **Main risk.** Slack text is untrusted input to an agent. The maintainer-label rule from T1.11 applies.

#### T5.10 · Slack: run updates, questions and approvals · M

- **Outcome.** The originating thread receives run updates (started, waiting, finished, gate result), agent questions with an answer box, and approval requests with approve and deny buttons that respect member permissions.
- **Scope.** In: updates, questions, approvals, permission checks. Out: other chat tools.
- **Requirements.** E2 (part).
- **Depends on.** T5.9, T3.9, T4.13.
- **Acceptance.**
  1. Given a run asks a question, then the thread shows it and an answer typed there resumes the run.
  2. Given a member without the approver flag presses approve, then Slack shows a refusal and nothing changes.
- **Research.** None beyond R5.1.
- **Main risk.** Noise. Default to one message per run, edited in place.

#### T5.11 · Run the gate replay benchmark · enabler · S

- **Outcome.** The default pipeline's Verify stage run against the T1.12 corpus, with the share of known defects caught, the false-rejection rate on clean controls, and the cost per item, published.
- **Scope.** In: one run of the benchmark per runtime. Out: tuning (feeds PH7).
- **Requirements.** Enabler: produces the only gate-quality number not swamped by small live samples (`docs/plan-validation.md` section 3).
- **Depends on.** T1.12, T5.7.
- **Acceptance.** The published result lists, per runtime, the catch rate on seeded defects, the false-rejection rate on at least 10 clean controls, and the total cost.
- **Research.** None needed.
- **Main risk.** A low catch rate here is a finding, not a failure of the task. It feeds the kill criteria in section 4.

---

### PH6 · MVP release and private alpha

**PRD release phase:** 1. MVP.

**Goal.** A team installs the product on infrastructure it controls in under 15 minutes, and five design-partner teams use it.

**Entry conditions.** PH5 exit criteria met. D-6 (telemetry) recorded. Data agreements signed with the first partners (T0.7).

**Exit criteria.**

1. The PRD's release 1 exit: 5 design-partner teams run 50 or more agent runs a week each, on infrastructure they operate. Autonomy rate above 30%.
2. Checkable form: the metrics report (T6.5) from each partner shows at least 50 runs in each of the last two weeks, and the autonomy rate, computed as defined in T6.5, is above 30% across partners.
3. The install-time test (T6.2) passes.

#### T6.1 · One-command self-hosted install · M

- **Outcome.** One install command starts the full product with Docker Compose on a single server, then a first-run page walks the owner through creating the GitHub App by manifest, connecting a repository, adding a model key and registering a runner.
- **Scope.** In: the Compose bundle, the install command, the first-run page, TLS by default with a documented way to bring a certificate. Out: Kubernetes and Helm (later), high availability.
- **Requirements.** G9, and the PRD's installation requirement.
- **Depends on.** T0.3, T1.8, T3.1, T4.2.
- **Acceptance.**
  1. Given a fresh Linux server with Docker, when the documented command runs, then the product is reachable over HTTPS and shows the first-run page.
  2. Given the first-run page, when the owner completes it, then a GitHub App exists for their organization through the manifest flow [S16], and a test run can start.
- **Research.** Verified [S16] for the manifest flow and its one-hour limit. Event delivery mode from R0.8.
- **Main risk.** Teams behind firewalls cannot receive GitHub webhooks. R0.8's fallback must work here.

#### T6.2 · Install-time test · enabler · S

- **Outcome.** An automated test that installs on a fresh virtual machine and drives the first-run page to a first agent run, timing it, run before each release.
- **Scope.** In: the test and its report. Out: human usability testing (part of T6.9).
- **Requirements.** Enabler for the PRD's installation requirement and its main adoption metric (time to first delegated run under 15 minutes).
- **Depends on.** T6.1.
- **Acceptance.** The test fails if the time from start of install to the first run's first event exceeds 15 minutes, excluding a documented wait for the model provider.
- **Research.** None needed.
- **Main risk.** Automated time is a lower bound on human time. Partner installs are timed too (T6.9).

#### T6.3 · Upgrades, backup, restore and export · M

- **Outcome.** Documented and tested upgrades between releases with database migrations, a backup and restore command, and a full export of items, runs, skills and configuration.
- **Scope.** In: those four operations. Out: zero-downtime upgrades.
- **Requirements.** G9, and the PRD's portability requirement (full export).
- **Depends on.** T6.1.
- **Acceptance.**
  1. Given a populated install on release N, when it upgrades to N+1, then all items, runs and audit records are intact (checked by counts and hashes).
  2. Given a backup restored onto a fresh server, then the board and run history match the original.
  3. The export command produces files that a documented import can load into a new install.
- **Research.** None needed.
- **Main risk.** Migrations on the event log. Never rewrite events; migrate projections.

#### T6.4 · Opt-in telemetry · PRD gap 5 · M

- **Outcome.** An opt-in, anonymous telemetry module, off by default, that sends only the counts named in D-6 (for example installs that reached a first run, time to first run, weekly runs), with the payload visible to the admin before it is sent.
- **Scope.** In: the module, the admin setting, a public page listing every field. Out: any per-user or code-content data.
- **Requirements.** PRD gap 5. The PRD's main adoption metric (time to first delegated run) and weekly active teams cannot be measured on self-hosted installs without it.
- **Depends on.** T6.1, D-6.
- **Acceptance.**
  1. Given a fresh install, then no telemetry is sent until an admin turns it on (checked by a network capture).
  2. Given telemetry is on, then each payload matches the published field list exactly.
- **Research.** None needed.
- **Main risk.** Opt-in rates will be low, so these numbers will undercount.

#### T6.5 · Metrics report for the MVP exit · PRD gap 5 · M

- **Outcome.** A report each install can generate and a partner can share under the data agreement: runs per week, autonomy rate, gate rejection rate, first-touch merge rate, review latency against the partner's baseline (from T0.7), and cost per merged item.
- **Scope.** In: the definitions, the computation from the event log and GitHub data, an export. Out: the insights dashboards (G6, T9.15).
- **Requirements.** PRD gap 5. The MVP exit criterion uses autonomy rate, which the PRD defines for items that passed the readiness check (A5, P1) and which G6 (P1) computes.
- **Depends on.** T4.1, T4.3, T5.5, T0.7.
- **Acceptance.**
  1. The report states each metric's definition in words. Autonomy rate at MVP: share of agent-assigned items merged with no commits authored by a person (identified by G1 agent identities), counting only items whose acceptance criteria were present when the run started (stand-in for the readiness check).
  2. Given a seeded dataset with known values, when the report runs, then every metric matches the expected value.
- **Research.** None needed.
- **Main risk.** The stand-in readiness rule differs from the PRD's A5. State that next to the number.

#### T6.6 · Security review of the MVP · enabler · M

- **Outcome.** The threat model extended to the full MVP (gateway, OAuth, Slack, install), an internal security review against it, and fixes or accepted-risk records for every finding rated high or critical.
- **Scope.** In: the review, fixes for high and critical findings, the record. Out: the third-party penetration test, which the PRD sets before GA (T7.13).
- **Requirements.** Enabler: the PRD's security requirement and its "security incident" risk.
- **Depends on.** T0.6, T4.12, T5.10, T6.1.
- **Acceptance.** No open high or critical finding without a fix or an accepted-risk record signed by the owner named in D-4.
- **Research.** None needed.
- **Main risk.** Findings that require redesign (for example of D3 enforcement). Run the review as early in the phase as the features allow.

#### T6.7 · Documentation for operators and pipeline authors · enabler · M

- **Outcome.** Published docs: install and upgrade, runner setup, pipeline file reference, agent roles, skills, tool permissions and the enforcement matrix, gates and evidence, GitHub and Slack setup, the API and CLI reference, and the telemetry field list.
- **Scope.** In: those pages, tested by following them on a fresh install. Out: marketing pages.
- **Requirements.** Enabler: the install target and design-partner onboarding depend on it.
- **Depends on.** T6.1, T4.6, T5.3.
- **Acceptance.** A person who did not build the product follows the install and first-pipeline pages on a fresh server and reaches a gated pull request without help, recorded.
- **Research.** None needed.
- **Main risk.** Docs drift. Include doc updates in the definition of done (section 4).

#### T6.8 · Release process · enabler · S

- **Outcome.** Versioned releases with a changelog, signed container images, an SBOM per release, and a documented support window for the alpha.
- **Scope.** In: the release pipeline and its documentation. Out: package-manager distribution of the CLI beyond one channel.
- **Requirements.** Enabler: partners need a predictable way to install and upgrade; the PRD's supply-chain concern applies to the product itself.
- **Depends on.** T0.4, T6.3.
- **Acceptance.** Given a tagged release, then signed images, an SBOM and a changelog entry are published, and the image signature verifies with the documented command.
- **Research.** None needed.
- **Main risk.** None notable.

#### T6.9 · Design-partner onboarding and alpha operations · enabler · S

- **Outcome.** Each design partner installed, timed, trained on the default pipeline, and reviewed weekly using its metrics report.
- **Scope.** In: per-partner install session, weekly review, an issue channel. Out: features partners request (triaged into PH7 to PH9).
- **Requirements.** Enabler: the PRD's release 1 exit criterion.
- **Depends on.** T6.1 to T6.8, T0.7.
- **Acceptance.** For each partner: install time recorded, first gated pull request recorded, and one metrics report per week shared.
- **Research.** None needed.
- **Main risk.** Partners stop after week one. Track weekly use against the kill criteria in section 4.

---

### PH7 · v1 pipeline depth (public beta)

**PRD release phase:** 2. v1, public beta.

**Goal.** The PRD's full headline flow: a readiness check, stage-to-stage handoff, an independent reviewer, retries with escalation, guided human review, parallel runs, sub-agents and triggers.

**Entry conditions.** PH6 exit criteria met.

**Exit criteria.**

1. Every acceptance criterion of T7.1 to T7.13 passes.
2. The replay benchmark (T5.11) is re-run with the independent reviewer (T7.4), and its result is published next to the MVP result.
3. The third-party penetration test is complete and every critical finding is fixed.
4. The public beta is open: the install docs are public and the release is announced.

#### T7.1 · Readiness score · M

- **Outcome.** Each item gets a readiness result that flags missing scope, acceptance criteria or repository context; an agent stage can require a passing result before a run starts.
- **Scope.** In: rule-based checks, an optional agent-based check, the stage setting. Out: automatic rewriting of items.
- **Requirements.** A5.
- **Depends on.** T2.6, T3.10.
- **Acceptance.** Given an item with no acceptance criteria entering a stage that requires readiness, then no run starts and the card lists what is missing.
- **Research.** None needed.
- **Main risk.** False flags annoy people. Let an approver mark an item ready.

#### T7.2 · Stage-to-stage handoff · M

- **Outcome.** A stage's run output (summary, branch, evidence, open questions) becomes the next stage's input through a structured handoff note.
- **Scope.** In: the handoff note schema, writing it at run end, injecting it at the next run's start, showing it on the card. Out: parallel fan-out (T7.7).
- **Requirements.** B8.
- **Depends on.** T5.7.
- **Acceptance.** Given Build finishes, when Verify starts, then the Verify run's first prompt contains Build's handoff note and the card shows it.
- **Research.** None needed.
- **Main risk.** Notes that grow without bound. Cap the size.

#### T7.3 · Retry and escalation rules · M

- **Outcome.** The pipeline can say: on failure, retry up to N times, optionally with another agent role or model, then escalate to a named person or group.
- **Scope.** In: rule syntax, evaluation, the escalation notice. Out: automatic model selection (G7, T7.12).
- **Requirements.** B12.
- **Depends on.** T7.2, T3.3.
- **Acceptance.** Given a rule "retry 2 times, then escalate to the tech lead", when Verify fails three times, then two retries run and the third failure assigns the item to the tech lead with the failure notes.
- **Research.** None needed.
- **Main risk.** Retry loops spend budget. Budgets (T4.4) still apply.

#### T7.4 · Independent reviewer agent role · M

- **Outcome.** A Reviewer agent role that is required to differ from the Implementer in agent role and can be required to differ in model or runtime; its verdict is evidence.
- **Scope.** In: the independence rule, the verdict format, tests. Out: human guided review (T7.5, T7.6).
- **Requirements.** F4.
- **Depends on.** T5.7, T7.2.
- **Acceptance.** Given a pipeline that requires a different model for review, when a pipeline file assigns the same model to both, then validation rejects the file.
- **Research.** None needed.
- **Main risk.** Independence of model does not guarantee independence of mistakes. The replay benchmark measures it.

#### T7.5 · Criteria-to-proof map · M

- **Outcome.** In Review, each acceptance criterion shows the evidence that proves it (a test, a diff hunk, a screenshot) or "no proof".
- **Scope.** In: linking evidence to criteria by agents and people, the map view. Out: grouping the diff (T7.6).
- **Requirements.** F5 (part).
- **Depends on.** T2.6, T5.2.
- **Acceptance.** Given three criteria and evidence linked to two, then the map shows two proven and one "no proof", and the gate can require all to be proven.
- **Research.** None needed.
- **Main risk.** Agents linking weak proof. Show who linked each item.

#### T7.6 · Guided review: changes grouped by intent, risk highlighted · M

- **Outcome.** The review screen groups the diff by intent (as described by the Implementer and checked by the Reviewer) and highlights risky areas (security-sensitive files, large deletions, changed tests).
- **Scope.** In: grouping, risk rules, the review screen. Out: line-level comments (GitHub keeps those).
- **Requirements.** F5 (part).
- **Depends on.** T7.5, T7.4.
- **Acceptance.** Given a pull request that changes a test file and deletes 200 lines, then both are highlighted with the rule that flagged them.
- **Research.** None needed.
- **Main risk.** The grouping is generated text and may be wrong. Always offer the raw diff.

#### T7.7 · Parallel runs and comparison · M

- **Outcome.** One item can fan out to several agent roles or models at once; their results appear side by side, and a person picks one to continue.
- **Scope.** In: fan-out, comparison view (diff, cost, evidence), selection. Out: automatic selection.
- **Requirements.** B9.
- **Depends on.** T3.6, T4.4.
- **Acceptance.** Given a fan-out to two models, then both runs finish on separate branches, the comparison shows both diffs and costs, and choosing one closes the other's draft pull request.
- **Research.** None needed.
- **Main risk.** Cost doubles per item. Budgets apply to the sum.

#### T7.8 · Sub-agents: planner splits and dispatches · M

- **Outcome.** A Planner run can create sub-items with dependencies and dispatch them to agent roles in dependency order; the parent waits for the children.
- **Scope.** In: sub-item creation through MCP, dependency-ordered dispatch, parent and child run links. Out: nested planning beyond two levels.
- **Requirements.** B10.
- **Depends on.** T2.5, T7.2.
- **Acceptance.** Given a plan with sub-items A, B (depends on A) and C, then A and C start first, B starts after A is Done, and the parent shows each child's run.
- **Research.** None needed.
- **Main risk.** Runaway splitting. Cap sub-items per plan.

#### T7.9 · Scheduled and GitHub-event triggers · M

- **Outcome.** Pipelines can start runs on a schedule, on a new GitHub issue, on a failed CI check and on a pull request comment.
- **Scope.** In: those four triggers. Out: alert triggers from observability tools (T9.11).
- **Requirements.** B11 (part).
- **Depends on.** T5.4, T3.10.
- **Acceptance.** Given a trigger "on failed check `test`, run Fixer", when that check fails on a linked pull request, then a Fixer run starts within the delivery latency from R0.8.
- **Research.** None beyond R0.8.
- **Main risk.** Comment triggers from untrusted users. Apply the maintainer rule from T1.11.

#### T7.10 · Starter skills, part 1 · M

- **Outcome.** Four starter skills in the Agent Skills format, tested on both runtimes: triage, spec writing, implementation plan, test-first build.
- **Scope.** In: the skills, a test per skill on both runtimes, licence and provenance records. Out: the remaining three (T7.11).
- **Requirements.** C6 (part).
- **Depends on.** T4.8, R0.4.
- **Acceptance.** Each skill passes `skills-ref validate` [S9] and runs on both runtimes against two sample items with results recorded.
- **Research.** Verified [S9].
- **Main risk.** Skill quality is hard to judge. Use the replay benchmark where it applies.

#### T7.11 · Starter skills, part 2 · M

- **Outcome.** Three more starter skills: code review, release notes, incident follow-up, with the same tests.
- **Scope.** As T7.10.
- **Requirements.** C6 (part).
- **Depends on.** T7.10.
- **Acceptance.** As T7.10.
- **Research.** Verified [S9].
- **Main risk.** As T7.10.

#### T7.12 · Model routing rules · M

- **Outcome.** Rules that pick a model by work type, risk path or retry count (cheaper first, stronger on retry or for risky files).
- **Scope.** In: rule syntax, evaluation at run start, recording which rule chose the model. Out: learned routing.
- **Requirements.** G7.
- **Depends on.** T7.3, T4.3.
- **Acceptance.** Given a rule "use the stronger model on retry", when a run is retried, then the retry uses the stronger model and the run record names the rule.
- **Research.** None needed.
- **Main risk.** None notable.

#### T7.13 · Third-party penetration test · enabler · S

- **Outcome.** A scoped, contracted penetration test of the beta, with findings tracked and critical findings fixed before GA.
- **Scope.** In: scoping, vendor selection, remediation tracking. Out: the remediation work itself, which goes into the affected tasks.
- **Requirements.** Enabler: the PRD's security risk names a third-party penetration test before GA.
- **Depends on.** T6.6.
- **Acceptance.** A signed test report exists and every critical finding has a merged fix verified by a re-test.
- **Research.** None needed.
- **Main risk.** Budget for an external test in a project with no revenue. Decide funding in D-4.

---

### PH8 · v1 runtimes, skills and MCP breadth

**PRD release phase:** 2. v1.

**Goal.** More runtimes through an open adapter SDK, local runners as a first-class option, portable and reviewed skills, and a fully logged, context-aware tool path.

**Entry conditions.** PH7 exit criteria met. D-10 (which runtimes next) recorded.

**Exit criteria.** Every acceptance criterion of R8.1 and T8.1 to T8.10 passes.

#### R8.1 · Next runtimes: Cursor, Copilot or a generic adapter · research · S (2 days)

- **Question.** For Cursor's and GitHub Copilot's command-line agents (and any open-source runtime D-10 names), how can each be driven non-interactively, what event stream does it expose, and what can be enforced for its tool calls?
- **Outcome.** A report in the same form as R0.1 and R0.2, and a recommendation for D-10.
- **Acceptance.** For each runtime: a headless run log, the list of enforceable tool paths, and the version tested.
- **Depends on.** None.
- **Research status.** Assumed → this task. Neither runtime was checked for this document.
- **Main risk.** A runtime with no headless mode or no tool-call control cannot meet D3.

#### T8.1 · Local machine runner · M

- **Outcome.** The runner from T1.5 hardened for developer machines: installs with the CLI, runs with the same isolation where the OS allows, and pauses when the machine sleeps.
- **Scope.** In: macOS and Linux, install through the CLI, isolation using each runtime's own sandbox [S3, S7]. Out: Windows native.
- **Requirements.** B3 (local machine, P1).
- **Depends on.** T3.1, T3.2.
- **Acceptance.** Given a laptop runner, when the laptop sleeps mid-run, then the run pauses and resumes on wake, or moves to another runner if configured.
- **Research.** Verified [S3, S7] for sandbox platforms.
- **Main risk.** Containers are not always available on laptops. Document the weaker isolation.

#### T8.2 · Open adapter SDK · M

- **Outcome.** A published SDK and specification for writing adapters, with the T3.5 contract suite as its conformance test.
- **Scope.** In: SDK, spec, a sample adapter, conformance instructions. Out: maintaining third-party adapters.
- **Requirements.** B2 (adapter SDK, P1).
- **Depends on.** T3.5.
- **Acceptance.** A sample adapter written only from the docs passes the contract suite.
- **Research.** None needed.
- **Main risk.** The common run schema may not fit every runtime. Version it.

#### T8.3 · Third runtime adapter · M

- **Outcome.** An adapter for the first runtime chosen in D-10, built on the SDK and passing the contract suite.
- **Scope.** In: one runtime. Out: the fourth (T8.4).
- **Requirements.** B2 (P1).
- **Depends on.** R8.1, T8.2.
- **Acceptance.** Passes the contract suite and the cross-runtime item test from PH3's exit criterion 2.
- **Research.** Assumed → R8.1.
- **Main risk.** As R8.1.

#### T8.4 · Fourth runtime adapter · M

- **Outcome.** As T8.3, for the second runtime chosen in D-10.
- **Scope, requirements, acceptance, research, risk.** As T8.3. Depends on R8.1, T8.2.

#### T8.5 · Skill sync to every supported runtime · M

- **Outcome.** Skills materialize correctly for every adapter, with a parity test per skill and runtime, and a report of fields a runtime ignores (for example `allowed-tools` [S9]).
- **Scope.** In: all adapters, the parity test, the report. Out: skill authoring tools.
- **Requirements.** C3.
- **Depends on.** T4.8, T8.3.
- **Acceptance.** Every starter skill passes its parity test on every adapter, or the report says why not.
- **Research.** Verified [S4, S8, S9] for the two MVP runtimes; others from R8.1.
- **Main risk.** Behavior differences that are not bugs in either runtime.

#### T8.6 · Skill and workflow changes: review, diff and dry run · M

- **Outcome.** A change to a skill, agent role or pipeline opens a change request with a diff, dry-runs against a chosen set of past items, shows the results next to the old version's, and applies only after approval. In-flight runs finish on the version they started with.
- **Scope.** In: change requests, dry runs, version pinning of in-flight runs. Out: automatic promotion.
- **Requirements.** C4, and the PRD's "workflow change" flow.
- **Depends on.** T4.8, T5.11.
- **Acceptance.** Given an edited skill, then the change request shows the diff and the dry-run outcome on at least 5 past items, and runs already running keep the old version.
- **Research.** None needed.
- **Main risk.** Dry runs cost tokens. Let admins cap the dry-run set.

#### T8.7 · Catalog of vetted MCP servers · M

- **Outcome.** A catalog of MCP servers the project has reviewed, each with its source, version, permissions and a one-step connect through the gateway.
- **Scope.** In: the catalog format, a review checklist, initial entries. Out: a public marketplace.
- **Requirements.** D4.
- **Depends on.** T4.12.
- **Acceptance.** Each catalog entry records the reviewed version and source; connecting one requires one confirmation and an OAuth consent where needed.
- **Research.** None needed; each entry's review is its own check.
- **Main risk.** Keeping reviews current. Pin versions as for skills.

#### T8.8 · Full tool-call log with redaction · M

- **Outcome.** Every tool call's arguments and results are stored, with redaction rules applied before storage, searchable per run.
- **Scope.** In: storage, redaction rules (defaults plus admin rules), search, retention setting. Out: exporting to external log systems.
- **Requirements.** D5.
- **Depends on.** T4.11, T4.5.
- **Acceptance.** Given a tool result containing a string matching a redaction rule, then the stored record contains the placeholder, not the string.
- **Research.** None needed.
- **Main risk.** Redaction misses. Default rules cover common credential formats; test with a corpus.

#### T8.9 · Context budgeting · M

- **Outcome.** A stage loads only the tools and skills it needs, and the run view shows how much of the context each took.
- **Scope.** In: tool filtering per stage at the gateway, skill list limits per runtime (Codex has a skills context budget, `skills.max_context_tokens` [S8]). Out: prompt compression.
- **Requirements.** D6.
- **Depends on.** T4.11, T4.8.
- **Acceptance.** Given a stage granted 3 of a server's 20 tools, then the run's tool list contains exactly those 3.
- **Research.** Verified [S8] for Codex's skill budget.
- **Main risk.** None notable.

#### T8.10 · Run traces with replay and OpenTelemetry export · M

- **Outcome.** Each run's trace (turns, tool calls, costs, timings) is replayable in the UI and exportable in OpenTelemetry format.
- **Scope.** In: trace model, replay view, OTLP export. Out: re-executing a run.
- **Requirements.** G5.
- **Depends on.** T8.8.
- **Acceptance.** Given a finished run, when exported, then an OpenTelemetry collector accepts the trace and shows one span per tool call.
- **Research.** Assumed: OpenTelemetry's generative-AI semantic conventions are suitable; not checked for this document → check at task start (time box half a day).
- **Main risk.** Secrets in traces. Apply T8.8's redaction first.

---

### PH9 · v1 tracker breadth, integrations and insight (GA)

**PRD release phase:** 2. v1, general availability.

**Goal.** Teams can migrate from their tracker, connect more code hosts and tools, and see cost and quality; full member permissions.

**Entry conditions.** PH8 exit criteria met.

**Exit criteria.**

1. Every acceptance criterion of R9.1 and T9.1 to T9.17 passes.
2. The PRD's release 2 exit: rework rate under 5%, three teams migrated fully from another tracker, weekly active teams at or above the target set after the beta baseline.

#### R9.1 · Third-party APIs for importers and integrations · research · M (3 days)

- **Question.** For Linear, Jira, Trello, GitHub Issues, GitLab, Bitbucket, Sentry, Datadog, PagerDuty, Figma, Notion, Confluence and Google Drive: which API, auth model and change feed does each offer for two-way sync or context reading, and what are the rate limits?
- **Outcome.** One page per system, used by T9.3 to T9.13.
- **Acceptance.** Each page cites the system's current documentation with the date read.
- **Depends on.** None.
- **Research status.** Assumed → this task. None of these was checked for this document.
- **Main risk.** Some systems offer no change feed, which makes two-way sync polling-heavy.

#### T9.1 · Projects, milestones and cycles · M

- **Outcome.** Items group into projects with milestones, and into time-boxed cycles, visible on the board and in the API.
- **Requirements.** A6. **Depends on.** T2.5. **Scope.** In: the three groupings. Out: roadmaps and OKRs (a PRD non-goal).
- **Acceptance.** Given a cycle, then the board can filter to it and the API returns its items and completion count.
- **Research.** None needed. **Main risk.** None notable.

#### T9.2 · List, timeline and run-centric views · M

- **Outcome.** Three more views over the same data: a list, a timeline by dates, and a run view grouped by run status.
- **Requirements.** A7. **Depends on.** T2.3, T9.1. **Scope.** In: the three views. Out: Gantt dependencies editing.
- **Acceptance.** A change in one view appears in the others within 1 second (T2.1's sync), and each view meets the performance budget.
- **Research.** None needed. **Main risk.** Performance on large timelines.

#### T9.3 · Two-way sync engine · M

- **Outcome.** A shared engine for importers: field mapping, identity mapping, change detection both ways, conflict rules and a sync log.
- **Requirements.** A8 (part). **Depends on.** R9.1, T2.1. **Scope.** In: the engine. Out: per-tracker connectors (T9.4 to T9.7).
- **Acceptance.** Given a scripted fake tracker, the engine passes a test suite covering create, edit and delete in both directions and one conflict per field type.
- **Research.** Assumed → R9.1. **Main risk.** A sync engine is a product of its own (the PRD's "two products" risk).

#### T9.4 · GitHub Issues importer and sync · M

- **Requirements.** A8 (part). **Depends on.** T9.3. **Outcome.** Import and two-way sync with GitHub Issues. **Scope.** In: issues, labels, assignees, comments. Out: Projects (GitHub's).
- **Acceptance.** Given a repository with 500 issues, then all import with labels and assignees mapped, and an edit on either side appears on the other within the sync interval.
- **Research.** Assumed → R9.1. **Main risk.** Rate limits.

#### T9.5 · Linear importer and sync · M

- As T9.4, for Linear. **Requirements.** A8 (part). **Depends on.** T9.3. **Research.** Assumed → R9.1.

#### T9.6 · Jira importer and sync · M

- As T9.4, for Jira. **Requirements.** A8 (part). **Depends on.** T9.3. **Research.** Assumed → R9.1. **Main risk.** Custom fields and workflows vary per site; support a mapping file.

#### T9.7 · Trello importer and sync · M

- As T9.4, for Trello. **Requirements.** A8 (part). **Depends on.** T9.3. **Research.** Assumed → R9.1.

#### T9.8 · CI and deploy evidence beyond GitHub Actions · M

- **Outcome.** Evidence from at least two more CI or deploy systems, chosen from partner demand, through a generic commit-status reader plus one native integration.
- **Requirements.** E3 (P1). **Depends on.** T5.6, R9.1. **Scope.** In: generic commit statuses [S15] and one native system. Out: others.
- **Acceptance.** Given a commit status from an external CI with context `ci/x`, then it appears as evidence with its state and link.
- **Research.** Verified [S15] for commit statuses; the native system assumed → R9.1. **Main risk.** None notable.

#### T9.9 · GitLab integration · M

- **Outcome.** GitLab repositories, merge requests, pipelines and approvals with the same features as E1, including gate publishing.
- **Requirements.** E4 (part). **Depends on.** R9.1, T5.5. **Scope.** In: GitLab.com and self-managed. Out: Bitbucket.
- **Acceptance.** The PH3 cross-runtime item test passes on a GitLab repository, ending with a merge request blocked by the gate until it passes.
- **Research.** Assumed → R9.1. **Main risk.** Agent identity model differs from GitHub Apps.

#### T9.10 · Bitbucket integration · M

- As T9.9, for Bitbucket. **Requirements.** E4 (part). **Depends on.** R9.1, T5.5. **Research.** Assumed → R9.1.

#### T9.11 · Sentry integration and alert triggers · M

- **Outcome.** Sentry issues create work items with stack trace and release context, and pipelines can trigger runs on new alerts.
- **Requirements.** E5 (part), B11 (alerts). **Depends on.** R9.1, T7.9.
- **Scope.** In: Sentry, the alert trigger type. Out: Datadog and PagerDuty (T9.12).
- **Acceptance.** Given a new Sentry issue matching a rule, then an item exists with the stack trace and a run starts if the pipeline says so.
- **Research.** Assumed → R9.1. **Main risk.** Alert storms. Deduplicate by fingerprint.

#### T9.12 · Datadog and PagerDuty integrations · M

- As T9.11, for Datadog monitors and PagerDuty incidents. **Requirements.** E5 (part). **Depends on.** T9.11. **Research.** Assumed → R9.1.

#### T9.13 · Design and docs as context sources · M

- **Outcome.** Linked Figma, Notion, Confluence and Google Drive documents are readable by runs as context, through the MCP gateway where a server exists.
- **Requirements.** E6. **Depends on.** R9.1, T8.7. **Scope.** In: read-only context. Out: writing back (A9, P2).
- **Acceptance.** Given an item linking a document from each system, then a run can read each through a granted tool, and an ungranted run cannot.
- **Research.** Assumed → R9.1. **Main risk.** Four systems in one week is tight; split if R9.1 shows no MCP server for one of them.

#### T9.14 · TypeScript and Python SDKs · M

- **Outcome.** Generated and hand-finished SDKs for the REST API in TypeScript and Python, published to their package registries.
- **Requirements.** E9 (SDKs, P1). **Depends on.** T2.7. **Scope.** In: both SDKs, examples. Out: other languages.
- **Acceptance.** Each SDK's test suite covers every endpoint against a test server.
- **Research.** None needed. **Main risk.** Package names; part of the name check in D-12.

#### T9.15 · Insights dashboards · M

- **Outcome.** Cycle time, autonomy rate, rework, cost per merged item, by agent role, model, skill and work type.
- **Requirements.** G6. **Depends on.** T6.5, T4.3. **Scope.** In: the dashboards, based on T6.5's definitions. Out: custom reports.
- **Acceptance.** Given the seeded dataset from T6.5, each dashboard shows the expected values.
- **Research.** None needed. **Main risk.** "Runner cost" cannot be observed on team-owned infrastructure; show model cost and let admins enter a runner cost rate.

#### T9.16 · Skill analytics · M

- **Outcome.** For each skill: usage, success rate, cost and rework, compared with runs without the skill.
- **Requirements.** C5. **Depends on.** T9.15, T4.8.
- **Scope.** In: the comparison per skill. Out: causal claims.
- **Acceptance.** Given a skill used in 20 runs and absent in 20 comparable runs, then the page shows both groups' rates and the sample sizes.
- **Research.** None needed. **Main risk.** Small samples. Show sample sizes everywhere.

#### T9.17 · Member permissions, full model · M

- **Outcome.** The full G8 model: custom permission sets per workspace and team, replacing T2.10's three fixed levels with a migration.
- **Requirements.** G8. **Depends on.** T2.10. **Scope.** In: permission sets, team scoping, migration. Out: SSO and SCIM (G10, P2).
- **Acceptance.** Given T2.10's levels, after migration every member keeps exactly the permissions they had.
- **Research.** None needed. **Main risk.** Naming: use "member permission", never "role".

---

## 4. Cross-cutting

### Definition of done for every task

A task is done when all of these hold:

1. Every acceptance criterion passes, shown by an automated test or, where a test is impractical, a recorded demonstration linked from the pull request.
2. The code is reviewed and approved by someone other than the author.
3. CI is green: lint, unit and integration tests, licence check, vulnerability scan and secret scan (T0.4).
4. From PH1 on, the work went through myDevToDos itself, and the pull request carries its evidence.
5. From PH2 on, any new human action is also available through the API, the CLI and, from PH4 on, the MCP server, as the PRD's agent persona requires.
6. From PH4 on, every new agent action or policy decision writes an audit record (T4.5).
7. Secrets, tokens and model keys do not appear in logs, traces, API responses or transcripts. Authorization is checked on the server for every new route.
8. User-facing changes meet WCAG 2.1 AA and are keyboard-operable; the performance harness (from T2.11) does not regress.
9. Docs that the change affects are updated in the same pull request.
10. Any claim about a third-party system that the task relied on is cited or listed as an assumption in the pull request.

### Critical path

The longest dependent chain to the MVP exit runs:

T0.1 → T0.3 → T1.2 → T1.4 → T1.5 → T1.6 → T1.8 → T1.11 → T1.13 → PH2 (T2.1 → T2.5 → T2.7 → T2.10) → T3.1 → T3.2 → T3.4 → T3.7 → T3.9 → T4.6 → T4.11 → T4.12 → T4.13 → T5.1 → T5.3 → T5.7 → T6.1 → T6.6 → T6.9 → the PRD's release 1 exit.

Two things sit beside it and can stall the end of it regardless of engineering speed:

- **Design-partner recruiting** (T0.7, ongoing). Five teams at 50 runs a week each is the MVP exit criterion. Start on day one.
- **Research reports** R0.1, R0.2 and R0.3. If they show D3 cannot be enforced as the PRD states, T4.6 and T4.13 change, and so does the PRD.

### Decisions needed before tasks can start

| ID | Decision | Default proposed | Blocks |
| --- | --- | --- | --- |
| D-1 | Will there ever be a hosted or paid tier? | None planned; revisit at v1 GA | D-2, T0.2 |
| D-2 | Licence and contributor agreement | Apache-2.0 with a DCO, unless D-1 says a hosted tier is intended | T0.2 and every code commit |
| D-3 | Standalone tracker first, or agent layer on an existing tracker first | Open. The PRD's P0 implies standalone; `docs/plan.md` recommends attach-first. Owner decides | T1.3, PH2 (T2.1 to T2.5 change shape) |
| D-4 | Team size, target date, owner of security sign-off, budget for an external penetration test | Open | Calendar, T6.6, T7.13 |
| D-5 | Stack: language, database, event store, durable workflow engine | From R0.6 | T0.3 |
| D-6 | Telemetry and data sharing: off, opt-in anonymous counts, or partner agreements only | Opt-in anonymous counts plus partner data agreements | T0.7, T6.4, T6.5 |
| D-7 | API keys only, or also seat-subscription logins on runners | From R0.7; expected API keys only at MVP | T4.3, T4.4 |
| D-8 | Human login method | GitHub OAuth, then OIDC | T1.1 |
| D-9 | Gate enforcement on GitHub: check run through the GitHub App, or commit status | From R0.8; expected a check run named `mydevtodos/gates` | T5.3 |
| D-10 | Runtimes after Claude Code and Codex | From R8.1 | T8.3, T8.4 |
| D-11 | Go or no-go for public dogfooding | Go once T0.6 is approved and T1.11 passes | T1.13 |
| D-12 | Name and positioning check: package registries, domain, trademark, and whether "myDevToDos" reads as a personal to-do app | Open | Package publishing (T6.8, T9.14) |

### Risks

| Risk | Evidence | Mitigation in this plan |
| --- | --- | --- |
| Multi-runtime orchestration on the team's own compute is not a differentiator | The facilitator's check in `docs/plan-validation.md` found three open-source projects (Vibe Kanban, It's a Plan, Multica) that already assign issues to Claude Code, Codex and other runtimes on the team's own machines, with worktrees, live diffs or review gates. Not opened by this author | T0.5 verifies them first-hand and answers which differentiator is left. If only evidence gates remain, see proposed change 4 |
| The do-it-yourself baseline is good enough | Vendors' GitHub Actions integrations plus required status checks [S14] cost nothing | T0.5 tests it as a product. T5.3 builds on required checks rather than competing with them. Kill criterion below |
| Sustainability of a free, open-source product with monthly runtime churn | Vibe Kanban's owner announced closure in April 2026 for lack of a business model (reported by the facilitator, not opened by this author); both runtimes document version-specific behavior [S1] | T3.5 nightly contract tests; freeze at two runtimes until PH8; D-1 and D-4 settle funding and capacity |
| Tool-call policy is not enforceable everywhere | Codex hooks can fail open and do not cover hosted tools [S6]; Claude Code's sandbox covers shell commands only [S3]; Claude Code hooks do not run in bare mode [S1] | R0.1 to R0.3; T3.2 egress and container as the hard boundary; proposed change 3 |
| Repository-controlled configuration runs inside agent runs | Without `--bare`, Claude Code runs the repository's hooks and MCP servers even in an untrusted folder [S1]; Codex project MCP servers can run outside the sandbox when trusted [S5] | T0.6, T1.6 acceptance 3, T1.11, T3.4 acceptance 2 |
| Prompt injection through public issues during dogfood | The PRD's release 0 exit requires public dogfooding | T0.6 before any public run; maintainer label rule; no secrets in Build; egress allowlist |
| Cost and hard stops fail under seat subscriptions | Bare mode never reads OAuth credentials [S1]; Codex reports tokens, not currency [S5]; OpenAI advises against ChatGPT-managed auth on public repositories [S5] | R0.7, D-7, T4.3 records "cost unknown" rather than zero |
| MCP protocol transition | Current version `2026-07-28` is stateless; `2025-11-25` and earlier use a handshake [S11] | R0.5; T4.9 and T4.11 support both generations |
| Self-hosted installs cannot receive GitHub webhooks behind firewalls | Assumed; not checked for this document | R0.8 recommends polling or a relay; T6.1 must work with it |
| Fork pull requests | The Checks API does not detect pushes to fork branches [S13] | T5.3 proposes no fork support at MVP |
| The MVP is large for a small team | 41 to 70 engineer-weeks to the MVP exit by this plan's sizing | Proposed change 1 offers a smaller cut; D-4 sets capacity |
| Design partners not found, or below 50 runs a week | `docs/plan-validation.md` suggests about 20 runs a week is more realistic | T0.7 from day one; proposed change 8 |
| Gate value cannot be shown with live numbers | 5 teams and a few hundred runs give noisy rates | T1.12 and T5.11 replay benchmark |

### Kill and pivot checks

These come from `docs/plan.md` and `docs/plan-validation.md`; they are proposals, set before data arrives:

- After T0.5: if every differentiator except evidence gates is already provided by a surveyed product, re-scope to gates (proposed change 4) before PH2.
- After T5.11: if Verify catches fewer than half of seeded defects on both runtimes, redesign the gate before PH6.
- During the alpha: if 3 of 5 partners say the do-it-yourself baseline is enough, stop or pivot. If median partner install time exceeds 30 minutes, fix install before adding features. Any credential exfiltration incident stops the alpha.

### Open questions

1. D-3 is the largest open question: it decides whether PH2 is worth building.
2. Is a pipeline file per repository right for teams with many repositories, or should pipelines live at team level?
3. Should evidence attached by the implementing run count toward gates at all, or only evidence from CI and an independent reviewer?
4. What counts as "human edits to the code" for the north-star and autonomy metrics when a person asks for changes and the agent makes them?
5. How do runs behave when a model provider is down: wait, fail, or route to another model (G7 arrives only in PH7)?
6. The PRD's 500 concurrent runs per workspace and runs that survive restarts mid-turn: are both needed at v1 for teams of 5 to 200?

## 5. Proposed changes to the PRD

The traceability table above keeps the PRD's priorities. These are proposals for Draft v0.3, to be adopted or rejected by the author.

1. **Add the six gaps as requirements.** Human login (P0); a minimal approver and override permission (P0); the Tester agent role in the headline flow, or remove it from step 5; release recording on Done (P0 as "merge commit and GitHub deployment recorded", or remove it from step 7); opt-in telemetry and a metrics report for self-hosted installs (P0, because the MVP exit depends on it); cost handling when a runtime reports no cost (P0, under G2 and G3).
2. **Separate the two meanings of "role".** Keep "agent role" for the Core-concepts Role. Rename G8 to "Member permissions". Update the personas table, which says "role and skill management" for the tech lead.
3. **Re-word D3 and the Policy concept.** "Evaluated before each tool call" is only true for MCP traffic through the gateway and for tool paths the runtime's own permission system controls. Codex hooks can fail open and skip hosted tools [S6]; Claude Code's sandbox covers shell commands only [S3]. Replace with the enforcement matrix from R0.3, marking each tool path as enforced, best effort or not enforced, and make container egress the stated hard boundary.
4. **Alternative P0 cut**, if the teardown confirms that multi-runtime orchestration is already common (risk 1). Move up from P1: B8 and F4 as a fixed Build, Verify and Review pipeline; B12 as a fixed retry cap; A5 as a plain checklist; C6 as Implementer and Reviewer only. Keep B6 at P0 in full (cancel, pause, resume, redirect, takeover). This puts the product's distinct bet, evidence gates, inside the MVP.
5. **Define B6 takeover** as "the branch, the transcript and a handoff note, resumed on the engineer's machine", not a live session moved between machines. Claude Code can resume from a transcript file [S1]; Codex resumes by session ID [S5].
6. **Demote from P0:** A4 offline edits, GraphQL from E9, and E2 Slack (keep notifications through webhooks, T2.8). These cost roughly 3 to 4 engineer-weeks (T2.2, T2.12, R5.1, T5.9, T5.10) and do not test any differentiation hypothesis.
7. **Phase 0 exit criterion.** Add "at least one item per working day passes a CI gate before review", so dogfood tests the gate bet, not only delegation. Reconcile "two consecutive weeks" with the 30-item proposal in `docs/plan.md`.
8. **MVP exit criteria.** The autonomy rate depends on A5 and G6, both P1; use T6.5's stand-in definition or move them up. Consider about 20 runs per team per week instead of 50, as `docs/plan-validation.md` suggests. Add the replay-benchmark catch rate.
9. **State the MCP versions supported:** `2026-07-28` and the handshake-based `2025-11-25` [S11], and say the gateway holds upstream credentials because MCP forbids token passthrough [S12].
10. **Name the GitHub gate.** Add to E1 or F3: the gate result is published as a single required check that branch protection enforces; note that skipped jobs count as success on GitHub [S14] and that fork pull requests are out of scope at MVP [S13].
11. **Close the open question "independent project or internal tool"**: the PRD's own assumptions already say independent.
12. **Add the open-source competitors** (Vibe Kanban, It's a Plan, Multica, after T0.5 verifies them) and the do-it-yourself baseline to the landscape section, and reword differentiation hypothesis 1, which they already cover.
13. **Scale target.** 500 concurrent runs per workspace does not match 5 to 200-engineer teams on their own keys; propose a figure from partner data.
14. **Supply chain at P0.** With C4 at P1, only pinning (C2) protects at MVP. State that, and add "skills are materialized only from pinned versions; repository-provided skills are off by default" to C2 (T4.8).
