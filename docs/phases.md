# myDevToDos: execution phases and tasks

Dec 8, 2026 · Draft v0.2 · revised after two reviews · decisions D-1, D-2, D-3, D-5 and D-13 were recorded on Dec 8, 2026 in `docs/decisions/`; the task list is not yet re-cut for them

## Sources used

Project files, read in full:

- `docs/PRD.md`, Draft v0.2. Source of truth for scope, priorities and release phases.
- `docs/plan.md`. A proposal from an earlier review, not adopted. Used for context only.
- `docs/plan-validation.md`. A validation of `docs/plan.md`. Sections 2, 3, 6 and "Facilitator's checks" shaped the gap tasks marked `PRD gap` below.
- `docs/phases-validation.md`. Review 1 of Draft v0.1 (`cursor/gemini-4-argon`) and the facilitator's checks, with two of those checks corrected later.
- `docs/plan-discussion.md`. Review 2 of Draft v0.1 (`codex_2/gpt-6.2-astra`), which cross-checks review 1, and the facilitator's checks.
- `docs/archive/phases-v0.1.md`. Draft v0.1, unchanged. Line numbers in both reviews refer to it.
- `README.md`. Empty.

External pages, each opened on Dec 8, 2026. None of the pages shows a publication date, so the read date is the only date available. Version numbers quoted in a page are given where they matter.

| Ref | Page | What it was used to verify |
| --- | --- | --- |
| S1 | [Claude Code: run programmatically (headless)](https://code.claude.com/docs/en/headless) | `claude -p`, `--output-format json` and `stream-json`, `--bare`, `--allowedTools`, `--permission-mode`, `--permission-prompt-tool`, `--permission-prompts none`, `--max-budget-usd`, `--mcp-config`, `--resume` with a session ID or a `.jsonl` transcript path, `total_cost_usd`, SIGTERM and SIGINT behavior |
| S2 | [Claude Code: hooks reference](https://code.claude.com/docs/en/hooks) | `PreToolUse` fires on every tool call and can return `permissionDecision: "deny"`; MCP tools match as `mcp__<server>__<tool>` |
| S3 | [Claude Code: sandboxing](https://code.claude.com/docs/en/sandboxing) | OS sandbox covers Bash, PowerShell and Monitor commands only; bubblewrap and socat on Linux; network through a proxy with `allowedDomains`; `allowUnsandboxedCommands: false`; `failIfUnavailable` |
| S4 | [Claude Code: skills](https://code.claude.com/docs/en/skills) | Project skills load from `.claude/skills/<name>/SKILL.md`; extra directories with `--add-dir`; worktree lookup rules. Re-opened for v0.2: in a linked worktree with no `.claude/skills` at its root, Claude Code v2.1.277 or later loads the main checkout's project skills; `PreToolUse` hooks do not fire for commands a skill injects as it loads, `PreSkillShellCommand` does; `disableSkillShellExecution` does not affect bundled and managed skills |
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
| S18 | [Claude Code: CLI reference](https://code.claude.com/docs/en/cli-reference) | `--max-budget-usd` checks a client-side estimate; spend can pass the cap, so leave headroom; after `--continue` or `--resume`, totals restored from earlier runs do not count toward the cap; cap enforcement needs v2.1.217 or later. `--bare` skips auto-discovery of hooks, skills, MCP servers and `CLAUDE.md`, but skills in an `--add-dir` directory still load |
| S19 | [GitHub REST: rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) | Installation tokens: 5,000 requests per hour minimum; outside Enterprise Cloud, plus 50 per hour for each repository above 20 and each organization user above 20, capped at 12,500; Enterprise Cloud organization installations 15,000; secondary limits of 900 points per minute per REST endpoint, subject to change without notice |
| S20 | [GitHub: about protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) | Required status checks must have a `successful`, `skipped` or `neutral` status; required checks can be checks or commit statuses |
| S21 | [GitHub REST: best practices](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api) | A conditional request that returns `304 Not Modified` does not count against the primary rate limit when made with an `Authorization` header; honor `x-poll-interval`; stable sort orders keep pages returning `304` |

S1, S2, S3 and S6 were re-checked for v0.2 through the facilitator's checks in `docs/phases-validation.md` and `docs/plan-discussion.md`; the corrections they confirmed are applied below and listed in "Changes in v0.2". S18 to S21 and the re-opened S4 were opened by this author on Dec 8, 2026.

Not opened by this author: the open-source competitor pages (Vibe Kanban, It's a Plan, Multica) are cited from the facilitator's section of `docs/plan-validation.md`, which itself relies on third-party summaries. The PRD's landscape claims about Linear, Trello and GitHub Agent HQ were not checked. Both are covered by task T0.5. The Agent SDK cost-tracking page that review 2 cites was not opened; crash-segment cost reporting is assumed → R0.7.

## Changes in v0.2

"Review 1" is `docs/phases-validation.md` sections A to G; "review 2" is `docs/plan-discussion.md` sections 1 to 8; "facilitator" is the facilitator's checks in either file, including the confirmed corrections A to O in the revision brief; "own" is this author's.

| # | Change | Task IDs | Source |
| --- | --- | --- | --- |
| 1 | The hook strategy no longer rests on bare mode. R0.1 tests one non-bare launch profile in an isolated worktree with prepared, read-only configuration; skill runs never use bare mode | R0.1, T1.6, T4.8 | Facilitator (correction A); review 1 D.1; review 2 §1 finding 1 |
| 2 | Cost is stored raw and charged once per session segment; a resumed run gets the remaining allowance minus headroom; budget reservations are atomic. Review 1's formula in F.4 is not used | T1.6, T3.4, T4.3, T4.4, R0.7 | Facilitator (correction B); review 1 D.2; review 2 §1 finding 2, §7 item 5 |
| 3 | Claude Code hook failure behaviour (`onFailure: "block"` and versions), `PreSkillShellCommand`, and the `disableSkillShellExecution` exemptions are recorded per runtime and tested | R0.1, R0.3, T0.6, T4.6b, T4.7 | Facilitator (correction C); review 1 D.3; review 2 §1 finding 3 |
| 4 | Approvals are withheld by the gateway with a persisted request and a single-use grant, and promised only on paths that can withhold; the run pauses instead of holding a hook. Review 1's long-polling `PreToolUse` proposal is rejected | T4.13, T4.6a, T3.9, R0.2, R0.3 | Facilitator (correction D); review 1 D.4, F.1; review 2 §1 finding 4 and proposal (b) |
| 5 | The known bubblewrap failure inside unprivileged containers is cited; the target image is tested in a new two-day R0.11 | T1.17, R0.11 | Facilitator (correction E); review 1 D.5; review 2 §1 finding 5, §5 |
| 6 | Sandbox coverage tested per tool path (shell, web tools, local MCP server, hooks and helpers), plus a test that repository code cannot obtain the runtime credential | T1.11, T0.6 | Facilitator (correction F); review 1 D.6, E.3; review 2 §1 finding 6 |
| 7 | Gates require explicit `success` from the intended producer; raw conclusions are preserved | T5.1, T5.6, T9.8 | Facilitator (correction G); review 1 D.7; review 2 §1 finding 7 |
| 8 | GitHub polling limits stated; R0.8 measures catch-up under load before any latency or install-time promise; the `304` rule verified on S21 | R0.8, T1.8, T5.4, T6.1b, T6.2 | Facilitator (correction H); review 1 F.3; review 2 proposal (c); own (opened S21) |
| 9 | Empty read-only masks replaced: prepare validated settings and pinned skills, then mount read-only in an isolated worktree with a clean home; test that pinned skills activate and unbound ones do not. The worktree fallback verified on S4; the other unchecked details marked `Assumed` | T1.7, T1.17, T3.4, T4.8, R0.2, R0.4 | Facilitator (correction I); review 2 proposal (a) and "Not checked" |
| 10 | The replay benchmark stores the defective candidate, at least 10 clean controls and hidden labels; a catch counts only when the verdict identifies the known defect; the do-it-yourself baseline runs on the same corpus | T1.12, T5.11 | Facilitator (correction J); review 2 §8, §7 item 7 |
| 11 | Trust anchors: initial ownership bound to a setup token or preselected identity; gate decisions bound to producer, head commit, criteria revision and policy revision, with the stale-result test | T1.1, T6.1a, T5.1, T5.2, R1.1 | Facilitator (correction K); review 2 §8 |
| 12 | New T1.14 starts a run on stage entry in PH1; T3.10 states what T1.14 covers | T1.14, T3.10 | Facilitator (correction L); review 1 B.4; review 2 §4 |
| 13 | Traceability regenerated with a research column, a research table and a non-functional table; T3.3 marked `enabler`; four hidden dependencies made explicit (T0.2 now defines the labels, T1.3 specifies the reference machine, T3.9 starts the MCP server that T4.9 extends, definition of done point 4 is a bootstrap tied to T5.2) | Section 2, T0.2, T1.3, T2.11, T3.3, T3.9, T4.9, definition of done | Facilitator (correction M); review 1 B.1 to B.3; review 2 §7 item 8 |
| 14 | New tasks for retention of runs and logs, static upstream secrets (D2's acceptance criterion) and a measured concurrency target | T6.10, T4.14, T3.11 | Facilitator (correction M); review 1 B.1; review 2 §7 item 8 |
| 15 | Splits: T3.2 into T1.17 (scheduled in PH1; named T3.2a in the first v0.2 pass and renamed so that its ID matches its phase) and T3.2b; T4.6 into syntax and enforcement; T6.1 into packaging and TLS, and onboarding; T8.6 into change approval and replay; T0.7 into recruiting, data terms and baseline; T9.13 by connector; R9.1 into four research tasks; T6.9 into onboarding and four weeks of operations | T1.17, T3.2b, T4.6a, T4.6b, T6.1a, T6.1b, T8.6a, T8.6b, T0.7a to T0.7c, T9.13a to T9.13d, R9.1a to R9.1d, T6.9a, T6.9b | Facilitator (correction N); review 1 C; review 2 §6 |
| 16 | Fixtures for rich text, workflow mapping and incremental updates added to the Linear, Jira and Trello importers | T9.5, T9.6, T9.7 | Facilitator (correction N); review 1 C.8; review 2 §6 |
| 17 | The local runner's recovery promise stated: from the last acknowledged checkpoint; unpublished work on a lost machine is lost; heartbeat loss replaces OS sleep detection | T8.1 | Facilitator (correction N); review 1 C.7 and D; review 2 §6 |
| 18 | T2.2 and T2.4 kept as they were | T2.2, T2.4 | Facilitator (correction N); review 2 §2, §6 |
| 19 | New research tasks: GitHub Issues attach-first spike, container versus nested sandbox, OpenTelemetry conventions, evidence provenance | R0.10, R0.11, R8.2, R1.1 | Facilitator (correction O); review 1 D; review 2 §5 |
| 20 | Research time boxes: R0.8 to three days, R0.9 to two days; cross-machine resume moved to R0.9, cost semantics to R0.7 | R0.1, R0.2, R0.7, R0.8, R0.9 | Review 2 §5; own |
| 21 | Teardown restructured within its five days: one common gate scenario on every product, all five tasks only on the baseline and the closest competitor | T0.5 | Review 1 C.4; review 2 §6 |
| 22 | Claims that were stated as fact without a mark are now `Assumed` with a research task | T0.7c, T3.6, T3.8, T8.1 | Review 1 D ("Claims stated as fact") |
| 23 | Four disputed decisions written with options, costs and a default; D-13 and D-14 are new decision IDs | Section 4, T0.1, PH2 entry, PH6 | Facilitator brief; review 1 E, G; review 2 §3, §4, §7 |
| 24 | Alternative track: eight-week gate experiment, with T1.15 and T1.16 | T1.15, T1.16 | Review 2 §4 |
| 25 | Section 5: proposals 15 to 17 added; proposals 3, 7, 8, 10, 13 and 14 updated | Section 5 | Reviews 1 and 2; own |
| 26 | Sources S18 to S21 added; S4 re-opened | Sources used | Own |
| 27 | Overview, size sums and critical path regenerated; two risks added (cost after resume, stale evidence); a risk row that pointed to the wrong proposed change corrected | Sections 1 and 4 | Own |

## How to read this document

- **Phase IDs** are `PH0` to `PH9`. **Task IDs** are `T<phase>.<n>`. **Research tasks** are `R<phase>.<n>`; each has one question and a time box.
- **IDs are stable.** An ID is never renumbered or reused. A task that was too large is split into parts named `a`, `b`, ... under the same ID (for example T4.6a and T4.6b); the unsplit ID no longer names a task and is kept as a pointer. One split crosses phases: the container-isolation part of T3.2 is T1.17, scheduled in PH1 so that public dogfooding runs in a container; the egress-proxy part is T3.2b, in PH3.
- **Alternative track.** T1.15 and T1.16 are defined in "Alternative track: eight-week gate experiment" at the end of section 3. They are not part of the main plan or its size sums unless the owner adopts decision D-13.
- **Requirement IDs** are the PRD's (A1 to G10). A task marked **enabler** is needed for delivery but has no PRD requirement; the reason is given. A task marked **PRD gap** covers something the PRD's own flows need but no requirement lists; each gap is also listed in "Proposed changes to the PRD".
- **Sizes:** `S` is up to 2 engineer-days. `M` is 3 to 5 engineer-days. Nothing is larger; work that would be larger is split.
- **Research status:** `Verified [S#]` means the claim was checked against a source above. `Assumed → R#` means it is unverified and research task R# checks it. `None needed` means the task makes no third-party claim.
- **Terminology.** The PRD uses "role" for two things. In this document an **agent role** is the Core-concepts Role: a named agent configuration (runtime, model, instructions, skills, tool grants). A **member permission** is what a human user may do (G8). The two never share a name.
- **Phase sizes** are sums of task sizes (S as 0.2 to 0.4 engineer-weeks, M as 0.6 to 1.0, research tasks counted by their size letter like other tasks). They are judgments, not measurements, and exclude calendar time spent waiting on dogfooding or design partners.

## 1. Overview

| Phase | Name | PRD release phase | Goal | Exit criterion (summary) | Requirements completed | Size (engineer-weeks) |
| --- | --- | --- | --- | --- | --- | --- |
| PH0 | Foundations, decisions and research | 0. Prototype | Settle the decisions and verify the runtime facts that later tasks rest on | Blocking decisions recorded (D-3 after R0.10), `LICENSE` committed, CI green on a skeleton, reports R0.1 to R0.11 filed, threat model approved, teardown published | None (enablers only) | 7 to 12 |
| PH1 | Prototype slice and public dogfood | 0. Prototype | One pipeline, runs started on stage entry, Claude Code on a local runner inside a container, PR link, safe enough to run in public | The PRD's release 0 exit: the team builds myDevToDos with myDevToDos for two consecutive weeks, in public on its own repository, after T1.17 and T1.11 pass on the dogfood runner | None completed; partial A1, A2, A3, B1, B2, B3, B4, B5, B6, E1 | 8 to 13, plus 2 calendar weeks |
| PH2 | MVP core: work graph, board and API | 1. MVP | A tracker good enough for agent work, with the API and CLI parity the PRD demands | A1, A2, A3, A4 and E9 (API, webhooks, CLI) pass their acceptance criteria; performance budget met | A1, A2, A3, A4, E9 (P0 part) | 6 to 10 |
| PH3 | MVP runs: runners, adapters, isolation and steering | 1. MVP | Runs execute on self-hosted runners under both first runtimes, in isolation with an egress proxy, and a human can watch and steer them | B1, B2 (Claude Code and Codex), B3 (self-hosted), B4, B5, B6, B7 pass; concurrency measured (T3.11) | B1, B2 (P0 part), B3 (P0 part), B4, B5, B6, B7 | 6 to 10 |
| PH4 | MVP governance, skills and MCP | 1. MVP | Agents act under their own identity, inside budgets and tool permissions, with pinned skills and a managed tool path | C1, C2, D1, D2, D3, G1, G2, G3, G4 pass; enforcement matrix published with failure behaviour per runtime | C1, C2, D1, D2, D3, G1, G2, G3, G4 | 9 to 14 |
| PH5 | MVP evidence, gates and integrations | 1. MVP | "Done" requires passed gates with evidence bound to producer, head commit and revisions; GitHub and Slack are wired in | E1, E2, E3 (GitHub Actions), F1, F2, F3 pass; replay benchmark run once, against the do-it-yourself baseline | E1, E2, E3 (P0 part), F1, F2, F3 | 6 to 11 |
| PH6 | MVP release and private alpha | 1. MVP | A team installs myDevToDos on its own infrastructure in under 15 minutes and runs the alpha | The PRD's release 1 exit, at the thresholds recorded in D-14 (default: 5 design-partner teams each run 50 or more agent runs a week on infrastructure they operate; autonomy rate above 30%) | G9; the compliance requirement's retention controls (T6.10) | 6 to 11, plus alpha calendar time |
| PH7 | v1 pipeline depth (public beta) | 2. v1 | The full headline flow: plan, build, verify with an independent reviewer, retry, guided review | Listed requirements pass; third-party penetration test complete with criticals fixed; public beta opens | A5, B8, B9, B10, B12, C6, F4, F5, G7; B11 (schedule and GitHub events) | 7 to 12 |
| PH8 | v1 runtimes, skills and MCP breadth | 2. v1 | More runtimes, portable and reviewed skills, a governed tool path with full logs and traces | Listed requirements pass; the T3.11 harness meets the v1 scale target | B2 (P1 part), B3 (P1 part), C3, C4, D4, D5, D6, G5 | 7 to 12 |
| PH9 | v1 tracker breadth, integrations and insight (GA) | 2. v1 | Teams can migrate from another tracker and leads can see cost and quality | The PRD's release 2 exit: rework rate under 5%, three teams fully migrated, weekly active teams at or above target | A6, A7, A8, B11 (alerts), C5, E3 (P1 part), E4, E5, E6, E9 (SDKs), G6, G8 | 13 to 22 |
| — | v2 | 3. v2 | P2 requirements | Set at v1 GA, as the PRD says | Not scheduled | — |

To the MVP (PH0 to PH6) the sum is roughly 48 to 82 engineer-weeks, up from 41 to 70 in Draft v0.1. The increase comes from the splits (T0.7, T3.2, T4.6, T6.1, T6.9), the tasks the reviews found missing (R0.10, R0.11, R1.1, T1.14, T3.11, T4.14, T6.10), and larger research time boxes (R0.8, R0.9) and tasks (T1.7, T5.11). PH0 to PH4, the work before the first gate task, is 35 to 60. Through v1 GA (PH0 to PH9) the sum is 76 to 128. The alternative track (decision D-13, option B) adds 1.2 to 2.0. With the "small team" the PRD assumes, the MVP is many months. See "Proposed changes to the PRD" for a smaller cut.

## 2. Traceability

Every requirement in the PRD, with its PRD priority unchanged. Partial delivery in an earlier phase is shown in brackets. The Research column names the research tasks whose reports the listed tasks rest on. Tasks on the alternative track (T1.15, T1.16) appear only in the Notes column, because they are not part of the main plan.

| Req | Priority | Task IDs | Research | Notes |
| --- | --- | --- | --- | --- |
| A1 | P0 | (T1.3), T2.3, T2.4 | R0.10 | Shape depends on D-3 |
| A2 | P0 | (T1.2), T2.5 | R0.10 | Shape depends on D-3 |
| A3 | P0 | (T1.2), T2.6 | R0.10 | Shape depends on D-3 |
| A4 | P0 | T2.1, T2.2 | | Offline edits are in T2.2; see proposed change 6 |
| A5 | P1 | T7.1 | | |
| A6 | P1 | T9.1 | | |
| A7 | P1 | T9.2 | | |
| A8 | P1 | T9.3, T9.4, T9.5, T9.6, T9.7 | R9.1a | |
| A9 | P2 | Not scheduled | | P2. Release 3 scope is set at v1 GA |
| B1 | P0 | (T1.4), (T1.14), T3.10 | R0.10 | T1.14 is the PH1 slice (start on stage entry, authorization, idempotency); T3.10 adds manual assignment, the blocking rule and self-hosted routing |
| B2 | P0 (Claude Code, Codex), P1 (others, SDK) | (T1.6), T3.4, T3.5; P1: T8.2, T8.3, T8.4 | R0.1, R0.2; P1: R8.1 | |
| B3 | P0 (self-hosted), P1 (local machine) | T3.1; P1: (T1.5), T8.1 | R0.9 | The PRD's release 0 uses a local runner, so T1.5 builds a development-grade one early |
| B4 | P0 | (T1.7), T1.17, T3.2b | R0.1, R0.2, R0.11 | T1.17 is scheduled in PH1 so public dogfooding runs in a container |
| B5 | P0 | (T1.9), T3.6 | R0.2 | |
| B6 | P0 | (T1.10), T3.7, T3.8 | R0.9 | Cancel, pause, resume, redirect and takeover all have tasks |
| B7 | P0 | T3.9 | R0.5 | |
| B8 | P1 | T7.2 | | Alternative track slice: T1.16 |
| B9 | P1 | T7.7 | | |
| B10 | P1 | T7.8 | | |
| B11 | P1 | T7.9, T9.11 | R0.8, R9.1c | Alert triggers need E5, so they land in PH9 |
| B12 | P1 | T7.3 | | |
| B13 | P2 | Not scheduled | | P2 |
| C1 | P0 | T4.7 | | |
| C2 | P0 | (T1.7), T4.8 | R0.4 | T1.7 prepares the read-only skill directory that T4.8 fills |
| C3 | P1 | (T4.8), T8.5 | R0.4; P1: R8.1 | T4.8 already writes skills for the two MVP runtimes, because Codex cannot use a skill otherwise |
| C4 | P1 | T8.6a, T8.6b | | |
| C5 | P1 | T9.16 | | |
| C6 | P1 | T7.10, T7.11 | R0.4 | |
| C7 | P2 | Not scheduled | | P2 |
| D1 | P0 | (T3.9), T4.9, T4.10 | R0.5 | T3.9 starts the server with its first tool; T4.9 extends it |
| D2 | P0 | T4.11, T4.12, T4.14 | R0.5 | Static upstream secrets: T4.14, acceptance 1 |
| D3 | P0 | (T3.2b), T4.6a, T4.6b, T4.13 | R0.1, R0.2, R0.3, R0.11 | T3.2b supplies the egress boundary. Enforcement and failure behaviour differ by tool path; approvals only on paths that can withhold an action. See proposed change 3 |
| D4 | P1 | T8.7 | | |
| D5 | P1 | T8.8 | | |
| D6 | P1 | T8.9 | | |
| D7 | P2 | Not scheduled | | P2 |
| E1 | P0 | (T1.8), T5.4, T5.5 | R0.8 | |
| E2 | P0 | T5.9, T5.10 | R5.1 | |
| E3 | P0 (GitHub Actions), P1 (others) | T5.6; P1: T9.8 | R0.8; P1: R9.1b | |
| E4 | P1 | T9.9, T9.10 | R9.1b | |
| E5 | P1 | T9.11, T9.12 | R9.1c | |
| E6 | P1 | T9.13a, T9.13b, T9.13c, T9.13d | R9.1d | |
| E7 | P2 | Not scheduled | | P2 |
| E8 | P2 | Not scheduled | | P2 |
| E9 | P0 (API, webhooks, CLI), P1 (SDKs) | T2.7, T2.8, T2.9, T2.12; P1: T9.14 | | T2.12 is GraphQL, because the PRD lists it in E9 and does not exclude it from P0 |
| F1 | P0 | T5.1 | R1.1 | Required approver needs T2.10. Alternative track slice: T1.15 |
| F2 | P0 | T5.2 | R1.1 | Alternative track slice: T1.15 |
| F3 | P0 | T5.3 | R0.8 | Overrides need T2.10. Alternative track slice: T1.15 (no overrides) |
| F4 | P1 | T7.4 | | Alternative track slice: T1.16 |
| F5 | P1 | T7.5, T7.6 | | |
| F6 | P2 | Not scheduled | | P2 |
| F7 | P2 | Not scheduled | | P2 |
| G1 | P0 | T4.1 | R0.8 | |
| G2 | P0 | (T1.6), T4.2, T4.3 | R0.7 | Cost charged once per session segment |
| G3 | P0 | T4.4 | R0.7 | Resumed runs capped at the remaining allowance minus headroom |
| G4 | P0 | T4.5 | | Retention versus "immutable": T6.10 and proposed change 17 |
| G5 | P1 | T8.10 | R8.2 | |
| G6 | P1 | T9.15 | | A minimal metrics report for the MVP exit is T6.5 (PRD gap 5) |
| G7 | P1 | T7.12 | | |
| G8 | P1 | T9.17 | | A minimal approver permission is T2.10 (PRD gap 2) |
| G9 | P0 | T6.1a, T6.1b, T6.2, T6.3 | R0.6, R0.8 | |
| G10 | P2 | Not scheduled | | P2, and conditional on a hosted service. Human login is not deferred with it: see PRD gap 1 |

Non-functional requirements from the PRD:

| Area | Task IDs | Research | Notes |
| --- | --- | --- | --- |
| Performance | T1.3 (reference machine), T2.11 | | |
| Installation | T6.1a, T6.1b, T6.2 | R0.8 | The 15-minute target behind a firewall is measured in R0.8 before T6.2 asserts it |
| Reliability | T3.3, T8.1 | R0.6, R0.9 | |
| Security | T0.6, T1.11, T1.17, T3.2b, T4.6a, T4.6b, T4.7, T4.8, T4.14, T6.6, T7.13 | R0.1, R0.2, R0.3, R0.11 | |
| Privacy | T4.2 | | Teams choose the provider by key; no task sends team data elsewhere |
| Compliance | T4.5 (audit export), T6.10 (retention) | | Draft v0.1 had no retention task |
| Scale | T3.11 | | Draft v0.1 had no task; the target is set from T3.11's measurement (proposed change 13) |
| Cost | T4.2, T4.3 | R0.7 | |
| Portability | T6.3 | | |
| Accessibility | T2.4; definition of done, point 8 | | |

Research tasks and what they feed:

| Research | Question in short | Feeds tasks | Requirements |
| --- | --- | --- | --- |
| R0.1 | Claude Code launch profile, hooks and failure behaviour | T1.6, T1.7, T4.6b, T4.13 | B2, D3 |
| R0.2 | Codex configuration, hooks and failure behaviour | T1.7, T3.4, T3.6, T4.6b | B2, B5, D3 |
| R0.3 | Enforcement matrix with failure behaviour and approval capability | T3.2b, T4.6a, T4.6b, T4.13 | D3 |
| R0.4 | Skill portability and unbound-skill negatives | T4.8, T7.10 | C2, C3, C6 |
| R0.5 | MCP versions and gateway authorization | T3.9, T4.9, T4.11 | B7, D1, D2 |
| R0.6 | Durable orchestration in one install | T0.3, T3.3 | Reliability (enabler) |
| R0.7 | Cost under subscriptions and API keys; cost and caps on resume | T1.6, T4.3, T4.4 | G2, G3, PRD gap 6 |
| R0.8 | GitHub integration, polling under load | T0.2, T0.7c, T1.8, T4.1, T5.4, T5.6, T5.8, T6.1b, R1.1 | E1, E3, F3, G1, installation |
| R0.9 | Pause, resume, takeover, cross-machine resume | T3.7, T3.8, T8.1 | B3, B6 |
| R0.10 | GitHub Issues as the authoritative work item | T0.1 (D-3), T1.14 | A1, A2, A3, B1 |
| R0.11 | Container versus nested sandbox on the target image | T0.6, T1.11, T1.17 | B4, security |
| R1.1 | Evidence provenance | T5.1, T5.2; alternative track T1.15 | F1, F2 |
| R5.1 | Slack app model | T5.9 | E2 |
| R8.1 | Next runtimes | T8.3, T8.4, T8.5 | B2 (P1), C3 |
| R8.2 | OpenTelemetry semantic conventions | T8.10 | G5 |
| R9.1a | Tracker APIs | T9.3 to T9.7 | A8 |
| R9.1b | Code host and CI APIs | T9.8, T9.9, T9.10 | E3 (P1), E4 |
| R9.1c | Observability and incident APIs | T9.11, T9.12 | B11, E5 |
| R9.1d | Design and docs sources | T9.13a to T9.13d | E6 |

Gaps that the PRD's flows need but no requirement lists:

| Gap | What is missing | Task IDs |
| --- | --- | --- |
| PRD gap 1 | Human login for a self-hosted, multi-user instance, with a trust anchor for the first owner | T1.1, T2.7 (API tokens for humans), T6.1a (setup token at install) |
| PRD gap 2 | A minimal member permission to approve gates and override them, at P0 | T2.10 |
| PRD gap 3 | The Tester agent role used in step 5 of the headline flow | T5.7 |
| PRD gap 4 | "Release recorded" in step 7 of the headline flow | T5.8 |
| PRD gap 5 | Measuring the MVP exit metrics on self-hosted installs (telemetry decision, metrics report) | T0.7a, T0.7b, T0.7c, T6.4, T6.5 |
| PRD gap 6 | Cost tracking and hard stops when runtimes run on seat subscriptions instead of API keys | R0.7, T4.3, T4.4 |

Further gaps the reviews found are listed in proposed change 17; each is covered by a task above.

## 3. Phases and tasks

---

### PH0 · Foundations, decisions and research

**PRD release phase:** 0. Prototype.

**Goal.** Make the decisions that block code, set up a repository that can legally accept contributions, and turn the runtime and protocol claims that the design rests on into checked facts.

**Entry conditions.** None. This is the first phase.

**Exit criteria.**

1. Decisions D-1, D-2, D-3, D-4, D-5, D-8 and D-13 in section 4 are recorded with an owner and a date. D-3 is recorded after the R0.10 report.
2. A `LICENSE` file is on the default branch before the first commit that adds code.
3. A skeleton service builds and its tests run green in CI on every pull request.
4. Every research task R0.1 to R0.11 has a written report that answers its question, or states that it could not and why.
5. The threat model (T0.6) is approved by two people, one of them not its author.
6. The teardown report (T0.5) is published in the repository.

#### T0.1 · Record the blocking decisions · enabler · S

- **Outcome.** One decision record per decision D-1 to D-14 (section 4), each with the options, the choice or "open", an owner and a date. Records for D-1, D-2, D-3, D-4, D-5, D-8 and D-13 are closed.
- **Scope.** In: writing the records, getting the owner's sign-off. Out: the research behind D-3 (R0.10), D-5 (R0.6) and D-7 (R0.7), which feed records that close later.
- **Requirements.** Enabler: the PRD lists these as open questions, and tasks below cannot start without answers.
- **Depends on.** R0.10 (for the D-3 record only; the other records do not wait for it).
- **Acceptance.** Given the decision list in section 4, when a reader opens the decision records, then each of D-1, D-2, D-3, D-4, D-5, D-8 and D-13 shows a choice, an owner and a date; the D-3 record links the R0.10 report; and every task in this document that names a decision can find its record. A decision the owner does not make within the PH0 time box is recorded with the default from section 4 and marked "default, not chosen".
- **Research.** None needed.
- **Main risk.** D-3 (standalone tracker or agent layer first) changes the scope of PH1 and PH2. If it stays open, PH2 cannot start. The default in section 4 keeps work moving.

#### T0.2 · Repository baseline for an open-source project · enabler · S

- **Outcome.** `LICENSE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md` with a disclosure contact, a sign-off check (DCO) or CLA bot as decided in D-2, issue and pull request templates, the issue labels the dogfood uses (defined here: a maintainer-only authorization label and one label per pipeline stage, documented in `CONTRIBUTING.md`; T1.11 and T1.14 enforce them), and a short `README.md`.
- **Scope.** In: the files and the repository settings (branch protection on the default branch, required review). Out: a website, a name or trademark search (open question in the PRD; tracked in D-12).
- **Requirements.** Enabler: the repository is public with no license, which means no one may legally reuse or contribute code. The PRD's "open by default" principle needs this first.
- **Depends on.** T0.1 (D-1 hosted tier and D-2 license).
- **Acceptance.**
  1. Given a new pull request without a sign-off (or without a signed CLA, per D-2), when CI runs, then the contribution check fails.
  2. The default branch rejects direct pushes and requires one approving review.
  3. `SECURITY.md` names a contact address or a private reporting channel, and the repository's private vulnerability reporting is on.
  4. Given a contributor without maintainer access, when they try to add the authorization label to an issue, then GitHub refuses it.
- **Research.** Assumed → R0.8 that only people with triage access or above can apply labels on a repository.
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

- **Outcome.** A published report that surveys every product below, runs one common gate scenario (an item whose candidate change has a known defect, which a gate should stop before human review) on each product that can be installed or trialled, and runs all five real tasks from this repository only on the do-it-yourself baseline and on the closest competitor. Products: (a) a do-it-yourself baseline made of the vendors' GitHub Actions integrations for Claude Code and Codex, self-hosted Actions runners, branch-protection required status checks and CODEOWNERS; (b) Vibe Kanban; (c) It's a Plan; (d) Multica; (e) Linear's agent features; (f) GitHub Agent HQ. For each, it answers: Can it run on the team's own compute? Can a state transition require evidence? Do skills work across runtimes? Does it support more than one runtime? What does a myDevToDos gate add over a required status check?
- **Scope.** In: hands-on trials where the product can be installed or a trial account exists, reading each open-source project's own repository (including its `LICENSE` file and current maintenance state), and checking the PRD's landscape claims against their sources. Out: commercial pricing analysis.
- **Requirements.** Enabler: the PRD says the open-source survey must happen "before build starts" and the differentiation hypotheses must be validated by a teardown.
- **Depends on.** None.
- **Acceptance.**
  1. The report has one row per product and one column per question above, with every cell filled or marked "could not test" with the reason. The common gate scenario's result (stopped, not stopped, or could not test) is recorded for every product, and the five-task results for the baseline and the closest competitor.
  2. Every factual claim in the report links to a page opened during the teardown, with the date opened.
  3. The report confirms or corrects the facilitator's claims about Vibe Kanban (closure announced April 2026, community maintenance, latest release), It's a Plan (licence, security advisories) and Multica (licence).
  4. The report ends with a one-paragraph answer to: "Which of the PRD's four differentiators does no surveyed product already provide?"
- **Research.** Assumed → this task is the research. Time box: 5 days. Competitor facts in this document come from `docs/plan-validation.md`, not from the projects' own pages.
- **Main risk.** The answer to the last question may be "only evidence gates". That narrows the product, which is the point of doing it now.

#### T0.6 · Threat model before public dogfooding · enabler · M

- **Outcome.** A threat model of the PH1 prototype running on a public repository, with each threat, its likelihood and impact, a mitigation, and the task that implements the mitigation (mostly T1.11).
- **Scope.** In: public issues as untrusted input to an agent with write access; repository-controlled runtime configuration that executes during a run; skills and MCP servers pulled from git; credential exposure to build and test code; GitHub token scope; fork pull requests. Out: the full product's threat model, which T6.6 extends.
- **Requirements.** Enabler: the PRD's security requirement (prompt-injection defenses, sandboxed runs, default-deny egress, secrets never in traces) and its supply-chain risk. The release 0 exit criterion requires running in public, which exposes the prototype to anyone who can open an issue.
- **Depends on.** R0.1, R0.2, R0.8, R0.11.
- **Acceptance.**
  1. The model lists at least these threats, each with a mitigation and an owning task: prompt injection through issue text and comments; a pull request that adds `.claude/settings.json` hooks or `.mcp.json` servers which then run during a headless Claude Code run [S1]; repository `.codex/` configuration, hooks and `.agents/skills`; a malicious or changed skill, including commands it injects as it loads [S4]; build scripts reading model keys from the environment [S5]; web tools, hooks, local MCP servers and helper processes that run outside the shell sandbox with the launching user's access and can read credential files [S3]; a policy hook that fails or times out and lets the call run [S2, S6]; a GitHub token with more scope than the run needs; pushes from forks, which the Checks API does not detect [S13].
  2. Two reviewers, one not the author, approve it in a pull request.
  3. D-11 (public dogfood go or no-go) references the approved model.
- **Research.** Verified [S1] that without `--bare`, `claude -p` runs the project's hooks and connects its `.mcp.json` servers even in an untrusted folder, with no trust dialog. Verified [S5] that `codex exec` loads project configuration and project MCP servers only for trusted projects, and that project MCP servers can run commands outside the sandbox. Verified [S5] that OpenAI advises against job-level API key environment variables where repository code runs.
- **Main risk.** The mitigations may make the prototype too restrictive to be useful in dogfood. Accept that; loosen with evidence.

#### T0.7a · Design-partner recruiting: criteria and candidate list · enabler · S

- **Outcome.** Written qualification criteria for a design partner (runs Claude Code or Codex on real work today, hosts code on GitHub, can operate a server or CI runner it controls, can name one person who will attend a weekly review, accepts the data terms from T0.7b) and a candidate list scored against them.
- **Scope.** In: the criteria, the list, the first contact with each candidate. Out: onboarding (T6.9a). Recruiting continues through PH1 to PH5 as ongoing work, not as a task.
- **Requirements.** Enabler and PRD gap 5: the MVP exit criterion names 5 design-partner teams.
- **Depends on.** T0.1.
- **Acceptance.**
  1. The candidate list has at least 20 teams, each with a contact, the runtimes it uses today, and a mark against every criterion.
  2. The list reports the number of teams that meet all criteria separately from the number of candidates. "Candidate" and "qualified" are never summed.
- **Research.** None needed.
- **Main risk.** Recruiting is the real critical path to the MVP exit, and it does not shrink with engineering effort.

#### T0.7b · Design-partner data terms · enabler · S

- **Outcome.** A data-sharing agreement template that names each metric a partner shares (from T6.5's list), how it is sent, how long it is kept, and how a partner withdraws, consistent with decision D-6.
- **Scope.** In: the template and a plain-language summary for partners. Out: legal review in a specific jurisdiction, which the owner arranges under D-4.
- **Requirements.** Enabler and PRD gap 5: on self-hosted installs there is no way to see partner numbers without the partner's agreement.
- **Depends on.** T0.1 (D-6).
- **Acceptance.** Every metric named in T6.5's report appears in the template with its sharing method and retention period, and no metric outside that list does (checked by a reviewer against T6.5's draft list).
- **Research.** None needed.
- **Main risk.** Partners' legal teams may reject any sharing. The weekly review can use numbers the partner reads out instead.

#### T0.7c · Baseline extraction script · enabler · S

- **Outcome.** A script that computes a partner's baseline review latency and merge rate from its GitHub history, with written definitions of each event it uses.
- **Scope.** In: the definitions, the script, a test on this repository. Definitions: "review-ready" is the pull request's creation for non-draft pull requests and its `ready_for_review` timeline event for drafts; "first review" is the first review or review comment by someone other than the author; reviews by bots and by the author are excluded. Out: running it at partners (T6.9a).
- **Requirements.** Enabler and PRD gap 5: T6.5 compares partner review latency with this baseline.
- **Depends on.** T0.1.
- **Acceptance.**
  1. Given read access to a repository, when the script runs, then it outputs the median time from review-ready to first review and the share of pull requests merged without a follow-up commit after first review, for the last 90 days, with the count of pull requests excluded and why.
  2. Given a fixture repository with three pull requests of known timings, one of them a draft, one reviewed only by a bot, then the script's output matches the expected values.
- **Research.** Assumed → R0.8 that the time a draft became ready for review is available only from issue timeline events (`ready_for_review`) or the GraphQL `ReadyForReviewEvent`, not from the pull request object.
- **Main risk.** Teams that open pull requests ready for review and then push for days skew latency low. Report the median of pull requests with at least one commit after creation separately.

#### R0.1 · Driving and constraining Claude Code headless · research · S (2 days)

- **Question.** In a headless run, which launch profile lets myDevToDos deny every tool call it must deny (shell, file edit, web tools, MCP, commands a skill injects as it loads), supply only pinned skills, and keep repository-controlled hooks, settings and MCP servers from running?
- **Why it matters.** Bare mode cannot carry the hook strategy. In `--bare` mode, hooks passed with `--settings`, plugin hooks and Agent SDK hook callbacks do not run, and the run gets no list of available skills, even from an `--add-dir` directory [S1, S18]. Without `--bare`, a run executes the repository's hooks and `.mcp.json` servers [S1]. So the profile to test is a non-bare run whose configuration the runner prepares. When a Claude Code hook fails or times out, the action still runs unless the handler sets `onFailure: "block"` (command and HTTP handlers from v2.1.295, MCP-tool handlers from v2.1.328) [S2]. `PreToolUse` does not fire for commands a skill injects as it loads; `PreSkillShellCommand` does [S4].
- **Outcome.** A report with one tested launch profile and its controls. The profile: no `--bare`; an isolated worktree (T1.7) with a clean home directory; validated settings, a valid `.mcp.json` (or none) and the pinned skills written by the runner first and then mounted read-only; hooks supplied through managed settings with `onFailure: "block"`; `disableSkillShellExecution` on; the sandbox [S3] with `allowUnsandboxedCommands: false` and `failIfUnavailable`. Positive controls: a pinned skill activates and its permitted script runs; a runner-supplied `PreToolUse` deny holds for Bash, Edit, Write, WebFetch, WebSearch and an MCP call. Negative controls: a repository `.claude/settings.json` hook, a repository `.mcp.json` server and an unbound repository skill do not run; a hook that crashes, and a hook that exceeds its timeout, block the call; a skill-injected command is stopped by `PreSkillShellCommand` or by `disableSkillShellExecution`. The report also records what bare mode is still safe for: jobs that need neither hooks nor implicit skills.
- **Also confirm.** The `stream-json` event types the adapter will map; the default `PreToolUse` timeout (S2 gives 600 seconds for another event; the `PreToolUse` default was not found); SIGINT versus SIGTERM (exit 143) behavior; the Claude Code version tested. Cost semantics on resume move to R0.7, cross-machine resume to R0.9.
- **Acceptance.** The report includes the exact command line, settings files and mount layout of the profile, and a log for every positive and negative control above, each marked held or not held.
- **Depends on.** None.
- **Research status.** Verified [S1, S2, S3, S4, S18] for the documented behavior listed under "Why it matters". The combined profile's behavior is assumed until tested. Assumed → this task: that `onFailure: "block"` also blocks on timeout for every handler type in the tested version.
- **Main risk.** No profile may cover every tool path. Then D3 must be re-scoped (proposed change 3), and the paths without a fail-closed control are marked "best effort" in R0.3.

#### R0.2 · Driving and constraining Codex non-interactively · research · S (2 days)

- **Question.** With `codex exec`, which configuration gives a run a writable workspace, no repository-controlled hooks, MCP servers or skills, and a myDevToDos policy hook that can deny each tool call, and what happens when that hook fails or times out?
- **Why it matters.** S6 states that a `PreToolUse` error, timeout or malformed response can let the tool run, that hook timeouts default to 600 seconds, that hosted tools such as web search bypass hooks, and that hooks are "a useful guardrail, not a complete enforcement boundary". `permissionDecision: "ask"` is parsed but not supported: Codex marks the hook run as failed and continues the call [S6]. `PermissionRequest` fires only for commands that need approval [S6]. So neither hook can hold an arbitrary call for a human (T4.13). S5 states project configuration loads only for trusted projects.
- **Outcome.** A report testing: `--sandbox workspace-write`; a runner-level `requirements.toml` with `allow_managed_hooks_only = true` and a managed `PreToolUse` hook that denies; the same hook crashing and timing out; disabling hosted web search; that repository `.codex/` configuration and repository `.agents/skills` do not load in an untrusted project; `--json` event types, the `usage` token fields and any plan-update item the stream emits (for T3.6); how to interrupt a running turn; the Codex version tested. Session portability moves to R0.9.
- **Also confirm.** What `--ignore-user-config` and `--ignore-rules` each skip; whether MCP tool names work as `PermissionRequest` matchers, and which actions in `workspace-write` mode raise a `PermissionRequest` at all.
- **Acceptance.** The report shows, for shell, `apply_patch`, MCP and web search, whether a deny held, with logs, and states for each whether a hook crash or timeout leads to the call running.
- **Depends on.** None.
- **Research status.** Verified [S5, S6, S7] for the documented behavior listed under "Why it matters". Assumed → this task: the meaning of `--ignore-user-config` and `--ignore-rules`, MCP tool names as `PermissionRequest` matchers, and that an untrusted project's `.agents/skills` does not load.
- **Main risk.** Fail-open hooks [S6] mean the container (T1.17) and egress proxy (T3.2b) are the only hard boundary for Codex.

#### R0.3 · Tool-call enforcement matrix · research · S (1 day)

- **Question.** For each tool path (runtime shell, runtime file edit, runtime web tools, commands a skill injects as it loads, MCP through the gateway, MCP configured directly, hooks and helper processes, network egress from processes), where can myDevToDos enforce allow, deny and require-approval, what happens when the enforcing component fails or times out, and can the path withhold an action for the length of a human approval?
- **Outcome.** A matrix, one row per tool path and one column per runtime, with: the enforcement point (runtime permission system, hook, sandbox, container, egress proxy, MCP gateway, none); the failure behaviour recorded per runtime (Claude Code: a failed or timed-out hook lets the action run unless `onFailure: "block"` is set, with the minimum version per handler type [S2]; Codex: an error, timeout or malformed response can let the tool run [S6]); the hook timeout in force (600 seconds by default in Codex [S6], the Claude Code default from R0.1); and whether the path can withhold an action until an approver answers without holding a runner (only such paths may carry "require approval" in T4.13). It becomes the reference for T4.6a, T4.6b, T4.13 and the PRD's D3 wording.
- **Acceptance.** Every cell is filled and cites R0.1, R0.2, R0.11 or a source. The row for skill-injected commands names `PreSkillShellCommand` and `disableSkillShellExecution`, and states that the latter does not cover bundled and managed skills [S4].
- **Depends on.** R0.1, R0.2, R0.11.
- **Research status.** Verified [S2, S4, S6] for the documented failure behaviour. The rest is assumed → this task, built from R0.1, R0.2 and R0.11.
- **Main risk.** None beyond R0.1 and R0.2.

#### R0.4 · Skill portability across Claude Code and Codex · research · M (3 days)

- **Question.** Does the same Agent Skills folder produce equivalent behavior under Claude Code and Codex when placed where each runtime looks for it, and which fields behave differently?
- **Why it matters.** Both runtimes follow the Agent Skills format [S8, S9], but they look in different places: Claude Code in `.claude/skills/` [S4], Codex in `.agents/skills/` and `/etc/codex/skills` [S8]. The spec's `allowed-tools` field is experimental and support varies [S9]. The spec has no version field [S9], so pinning (C2) must be by git commit.
- **Outcome.** A report running three skills (an implementation plan, a test-first build, a code review) on both runtimes against the same three work items, comparing whether the skill activated, whether its scripts ran, and the outcome. It recommends how T4.8 should place skills and whether to rely on `allowed-tools`. It also tests the negative cases T4.8 depends on: an unbound skill in the repository's `.claude/skills`, in its `.agents/skills`, and in the main checkout of a linked worktree [S4] does not activate under the R0.1 and R0.2 launch profiles.
- **Acceptance.** Results table with 18 runs (3 skills × 3 items × 2 runtimes), each with a transcript link, plus one logged run per negative case and runtime showing the unbound skill absent from the run's skill list.
- **Depends on.** None.
- **Research status.** Locations, spec and the worktree fallback verified [S4, S8, S9]. Behavioral equivalence assumed. Assumed → this task: that masking `.codex/` alone would miss `.agents/skills` (the reason T4.8 prepares the whole skill set instead of masking).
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
- **Outcome.** A report and a recommendation for D-7. Expected default, to confirm or reject: API keys only at MVP. The report also measures cost semantics on resume, moved here from R0.1: `total_cost_usd` after `--resume` reports the conversation's whole total [S1], and `--max-budget-usd` ignores totals restored from earlier runs and can be overshot [S18]. It measures the overshoot on a short task with a low cap, what a segment that crashes before its final result reports, and the Codex `usage` fields across `codex exec resume`. It recommends the headroom T4.4 subtracts from the remaining allowance.
- **Acceptance.** The report quotes the relevant vendor terms with links and dates, and shows a sample cost record for each runtime and each auth mode tested. For Claude Code it shows the raw `total_cost_usd` of two consecutive segments of one session and the charged amount computed by T4.3's rule; and three capped runs with the cap, the reported spend and the overshoot.
- **Depends on.** None.
- **Research status.** Verified [S1, S18] for cumulative totals on resume, cap behavior and overshoot; [S5] for token-only reporting. Subscription reporting, terms and crash-segment reporting assumed → this task.
- **Main risk.** If many target teams run on subscriptions, G3 hard stops become estimates. That changes a P0 promise.

#### R0.8 · GitHub integration model for self-hosted installs · research · M (3 days)

- **Question.** How does a self-hosted install connect to GitHub with least privilege, publish gate results, and receive events when it sits behind a firewall, and how fast does it catch up under load?
- **Why it matters.** Only GitHub Apps can create check runs [S13]. Users with push access can create commit statuses [S15]. The manifest flow creates an app in one hour, returning its ID, private key and webhook secret [S16]. Pushes to fork branches are not detected by the Checks API [S13]. Branch protection accepts `successful`, `skipped` and `neutral` checks [S20]. Polling is bounded: installations get 5,000 requests per hour, plus 50 for each repository and each organization user above 20, capped at 12,500, or 15,000 on Enterprise Cloud [S19]; a `304` response to an authenticated conditional request does not count against the primary limit [S21]; secondary limits apply regardless [S19]. No task may promise a 15 to 30 second event latency or the 15-minute install behind a firewall until this is measured.
- **Outcome.** A report recommending: GitHub App via manifest as the default; the permission set; whether gate results publish as a check run or a commit status (D-9); how to receive events without a public URL (conditional polling as the default, inbound webhooks as an optional fast path when the install has a public URL), with measured latency; how fork pull requests are handled. A load measurement: with 20 and with 100 active pull requests on a test installation, the time to detect a new check result and a new review, the requests per hour consumed, the share answered `304`, and the time to catch up after a one-hour outage, while honoring `x-poll-interval` [S21].
- **Also confirm.** That per-run installation tokens can be scoped to one repository (T4.1); that only people with triage access or above can apply labels (T0.2); that the time a draft became ready for review comes from timeline events (T0.7c); that GitHub deployments and releases expose the commit SHA (T5.6, T5.8).
- **Acceptance.** A spike app created by the manifest flow on a test organization behind a network with no inbound port, which opens a draft pull request and sets a required check, with the permission list recorded; and a table of the load measurements above, with the polling interval recommended for each install size.
- **Depends on.** None.
- **Research status.** Verified [S13 to S16, S19 to S21] for the documented limits and behaviors. Measured latency and catch-up time are assumed → this task.
- **Main risk.** Polling at the latency the PRD's flows imply may not fit the rate limit for large installs. Then the latency promise is set per install size, and T6.1b documents the webhook fast path.

#### R0.9 · Pause, resume and takeover semantics · research · S (2 days)

- **Question.** What is the smallest reliable definition of pause, resume and local takeover for each runtime?
- **Why it matters.** B6 is P0. S1 shows Claude Code can resume from a session ID or a `.jsonl` transcript path, and that SIGINT ends a turn while SIGTERM (exit 143) leaves it unfinished. S5 shows Codex can resume a session ID and reuses its working directory and sandbox. Neither page documents a "pause" that holds state in memory.
- **Outcome.** A definition per runtime, tested: pause as "end the current turn, checkpoint the branch and transcript, release compute"; resume as "start a new process resuming that session"; takeover as "the branch, the transcript and a handoff note, resumed on the engineer's machine". The report states what does not survive (for example background shell processes).
- **Also test.** Cross-machine resume, moved here from R0.1 and R0.2: a Claude Code `.jsonl` transcript and a Codex session resumed on a second machine whose workspace path differs, with uncommitted changes left in the first machine's worktree.
- **Acceptance.** Logs of a pause, a resume on the same runner and a takeover on a different machine with a different workspace path, for each runtime, stating what happened to uncommitted changes.
- **Depends on.** None.
- **Research status.** Claude Code resume from a session ID or transcript path verified [S1] on the same machine; Codex resume by session ID verified [S5]. Resume on another machine with changed paths assumed → this task, for both runtimes.
- **Main risk.** Resumed sessions on another machine may reference paths that do not exist there.

#### R0.10 · GitHub Issues as the authoritative work item: attach-first spike · research · S (2 days)

- **Question.** Can a GitHub issue be the authoritative work item (identity, title, body, pull request lifecycle) while myDevToDos holds criterion IDs, runs, stage policy, evidence and approvals, so that P0 requirements A2, A3, B1 and F1 to F3 are met without building the standalone tracker first?
- **Why it matters.** D-3 is the decision with the largest effect on PH1 and PH2, and Draft v0.1 had no research behind it. All three reviewers lean towards attaching first; the PRD's P0 implies a standalone tracker. The owner needs evidence, not a lean.
- **Outcome.** A report with a field-ownership table (which side is authoritative for each field), and the results of round trips on a test repository: reordering and renaming acceptance criteria in the issue body while their IDs stay stable on the myDevToDos side; closing an issue by hand while its item is in Verify; editing the issue after a maintainer authorized it; deleting and transferring an issue. Each case states the observed result and the rule the product would apply. It shares the test installation with R0.8.
- **Acceptance.** Every case above has a logged result, and the report states whether closing an issue by hand can ever mark a gate passed (the required answer is no, and the report shows how that is enforced).
- **Depends on.** None.
- **Research status.** Assumed → this task. No GitHub Issues behavior was checked for this document beyond S13 to S16 and S19 to S21.
- **Main risk.** Criteria kept in free text in an issue body have no stable identity. The report may conclude that criteria must live on the myDevToDos side with a rendered copy in the issue.

#### R0.11 · Container isolation versus the runtime's nested sandbox on the target image · research · S (2 days)

- **Question.** On the runner image T1.17 will use, which combination of container isolation and each runtime's own sandbox keeps credentials, the file system and the network confined, and which controls does each combination lose?
- **Why it matters.** Bubblewrap fails to start inside an unprivileged container because it cannot mount a fresh `/proc`; the documented weaker setting (`enableWeakerNestedSandbox`) considerably weakens security [S3]. S3 establishes no corresponding result for Codex. The Claude Code sandbox wraps shell commands and their children only; web tools follow permission rules, and hooks, local MCP servers, LSP servers and helpers run with the launching user's access [S3].
- **Outcome.** A report testing, on the actual runner image and host kernel, three configurations per runtime: container with the runtime sandbox off; container with the runtime sandbox on (with the weaker nested setting where needed); container with a privileged or user-namespace setup that lets bubblewrap mount `/proc`. For each, three independent tests: can repository code read the runtime's model credential (environment, `/proc/<pid>/environ`, credential files in the home directory); can it read or write outside the worktree; can it reach a host off the allowlist from the shell, from a web tool and from a helper process. A table of controls lost per configuration and a recommendation for T1.17 and T1.11.
- **Acceptance.** For each configuration and runtime, a log of the three tests with pass or fail, on the image digest and kernel version recorded in the report.
- **Depends on.** None.
- **Research status.** Verified [S3] for the bubblewrap failure inside an unprivileged container and for the sandbox's coverage. Codex behavior inside a container and the results on the target image are assumed → this task.
- **Main risk.** The only configuration that runs the nested sandbox may need privileges that weaken the container. Then the container is the boundary and the runtime sandbox is off, recorded as a lost control.

---

### PH1 · Prototype slice and public dogfood

**PRD release phase:** 0. Prototype. Scope from the PRD: board, work items, one pipeline, Claude Code adapter on a local runner, GitHub PR link.

**Goal.** The smallest product that lets the team run its own development through myDevToDos, in public, without exposing secrets.

**Entry conditions.** PH0 exit criteria met. D-3 recorded (the board's scope depends on it). D-8 recorded (human login method).

**Exit criteria.**

1. The PRD's release 0 exit: the team builds myDevToDos using myDevToDos for two consecutive weeks, in public on the project's own repository.
2. Checkable form: on every working day of two consecutive weeks, at least one work item in this repository moved through the pipeline with an agent run started by stage entry (T1.14), and the run log, pull request and cost are visible on the card. A dogfood report (T1.13) lists every item, run, cost and outcome.
3. No threat in the approved threat model (T0.6) is open without its mitigation in place, and the T1.17 and T1.11 tests pass on the runner used for the public dogfood before its first public run.

#### T1.1 · Human login · PRD gap 1 · M

- **Outcome.** People sign in to a self-hosted instance with the method chosen in D-8 (default proposal: GitHub OAuth, with OIDC as the second provider). Sessions use secure, HTTP-only cookies and expire. Initial ownership is bound to a trust anchor chosen at install: either a one-time setup token the installer prints to the server console, or a GitHub identity named in the install configuration. Only the person who presents that token, or signs in as that identity, becomes the workspace owner.
- **Scope.** In: sign-in, sign-out, session expiry, the owner trust anchor, a list of members. Out: SSO and SCIM (G10, P2), member permissions beyond owner and member (T2.10).
- **Requirements.** PRD gap 1. No requirement covers human authentication; G10 covers only SSO for a hosted service, and the only OAuth in the PRD (D2) is for agents. A self-hosted, multi-user instance needs it.
- **Depends on.** T0.3.
- **Acceptance.**
  1. Given a fresh install configured with GitHub identity X, when a different GitHub user signs in first, then they are not owner and no owner exists yet; when X signs in, then X is owner and sees an empty board.
  2. Given a fresh install using a setup token, when a person signs in without presenting it, then they do not become owner; when the token has been used once, then presenting it again grants nothing.
  3. Given a signed-in session, when it is idle past the configured lifetime, then the next request redirects to sign-in.
  4. Given an unauthenticated request to any API route, then it returns 401 and no data.
  5. Session tokens and the setup token never appear in logs (checked by a test that scans log output).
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
- **Scope.** In: one board per workspace, drag and drop, arrow-key navigation, a card detail panel, and the written specification of the reference machine (CPU, memory, browser, network) that T2.11 adopts for the performance budget. Out: filters, saved views, the command palette (T2.3), offline (T2.2).
- **Requirements.** A1 (partial).
- **Depends on.** T1.1, T1.2, T1.4.
- **Acceptance.**
  1. Given a card in Ready, when a person drags it to Build, then the move persists after a page reload and is recorded as an event attributed to that person.
  2. Given keyboard focus on a card, when the person presses the move shortcut and an arrow key, then the card moves one column.
  3. A board with 200 items renders in under 1 second on the reference machine specified in this task.
- **Research.** None needed.
- **Main risk.** If D-3 chooses "agent layer first", this board becomes a run queue over GitHub Issues. Rewrite this task's outcome before starting it.

#### T1.4 · Pipeline file, version 0 · enabler · M

- **Outcome.** A documented schema for `mydevtodos.yaml` with stages (name, kind: manual, agent or mixed, the agent role to auto-assign) and agent roles (runtime, model, instructions, skills, tool grants). The control plane loads it from the repository's default branch and rejects invalid files with a line-numbered error.
- **Scope.** In: schema, validation, loading on push, one pipeline per repository. Out: exit gates (T5.1), two-way sync with the UI (later), versioned in-flight runs (T8.6a).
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
- **Scope.** In: registration with a one-time token, heartbeats, assignment, event upload, reconnect after a network drop. Out: containers (T1.17), egress policy (T1.11, T3.2b), multiple concurrent runs per runner (T3.1).
- **Requirements.** B3 (partial: the P1 local-machine runner, needed early because the PRD's release 0 names it).
- **Depends on.** T0.3, T1.2.
- **Acceptance.**
  1. Given a registered runner, when a run is assigned, then the runner starts it within 10 seconds and the first event appears on the card.
  2. Given the network drops for 60 seconds mid-run, when it returns, then the runner uploads buffered events in order and none are lost.
  3. A runner token can be revoked; a revoked runner cannot fetch assignments.
- **Research.** None needed.
- **Main risk.** The protocol is the contract every later runner implements. Document it before building on it.

#### T1.6 · Claude Code adapter, version 0 · M

- **Outcome.** An adapter that starts Claude Code headless in the run's workspace with the launch profile chosen in R0.1 (not bare mode: the profile prepares settings, hooks and skills itself), injects the agent role's instructions, maps `stream-json` events to a common run event schema (step, tool call, message, cost, result), and records cost and session ID per process segment. A segment is one runtime process: the first start, or one `--resume`.
- **Scope.** In: one runtime, one run at a time, the common run event schema (documented, shared with T3.4), the cost observation rule below. Out: skills (T4.8), MCP configuration (T4.11), policy hooks (T4.6b), budgets (T4.4).
- **Requirements.** B2 (partial).
- **Depends on.** R0.1, R0.7, T1.5, T1.7.
- **Acceptance.**
  1. Given a work item with acceptance criteria, when the adapter runs, then the run log shows each tool call with its name and a summary of its input, and the run ends with a status of succeeded or failed.
  2. The run record stores, per segment, the session ID, the raw `total_cost_usd` observed, and the charged amount: the raw value minus the raw value of the session's previous segment, charged once. Given a session whose first segment reported $0.40 and whose resumed segment reports $0.65, then the charges are $0.40 and $0.25 and the run total is $0.65, not $1.05. A replayed final event for the same segment adds nothing.
  3. Given the repository contains a `.claude/settings.json` with a hook and a `.mcp.json` with a server, when the adapter runs, then neither executes (test with a hook and a server that each write a marker file).
- **Research.** Verified [S1] for flags and output fields, and that `total_cost_usd` after `--resume` is the conversation's whole total. Verified [S1, S18] that bare mode cannot carry hooks or a skill list. The launch profile comes from R0.1.
- **Main risk.** Event formats change between Claude Code versions [S1 mentions version-specific behavior]. Pin the tested version on the runner.

#### T1.7 · Per-run workspace on a fresh branch, with prepared runtime configuration · M

- **Outcome.** Each run gets a git worktree on a new branch named after the item and run, a clean home directory, and runtime configuration the runner prepares before the runtime starts: validated settings, a valid `.mcp.json` or none, and a skill directory holding only the pinned skills (empty until T4.8). The runner writes these first and then mounts them read-only over the repository's `.claude/`, `.mcp.json`, `.codex/` and `.agents/` paths. It never mounts an empty directory over them, which would hide the pinned skills. The worktree is removed after the run ends and its branch is pushed.
- **Scope.** In: worktree creation, branch naming, the clean home, preparing and validating configuration, the read-only mounts, cleanup, refusing to run in a dirty or shared directory. Out: containers and scoped secrets (T1.17), network policy (T1.11, T3.2b), choosing which skills are pinned (T4.8).
- **Requirements.** B4 (partial).
- **Depends on.** T1.5, R0.1, R0.2.
- **Acceptance.**
  1. Given two runs on the same repository at once, then each works in its own directory on its own branch and neither sees the other's changes.
  2. After a run ends, its worktree directory no longer exists and its branch exists on the remote.
  3. Given the repository's `.claude/skills`, its `.agents/skills` and the main checkout's `.claude/skills` each contain an unbound skill, when a run starts, then none of the three appears in the run's skill list, and a skill placed in the prepared directory does.
  4. Given a process in the run tries to write to the prepared configuration, then the write fails, and the run's home directory contains no file from the runner host's user home.
- **Research.** Verified [S4] that in a linked worktree with no `.claude/skills` at its root, Claude Code v2.1.277 or later loads the main checkout's skills; the prepared directory always exists at the worktree root so that fallback cannot apply. Verified [S5] that Codex loads project configuration only for trusted projects. Assumed → R0.2 and R0.4: that `.agents/skills` in an untrusted project does not load, and what `--ignore-user-config` skips.
- **Main risk.** Leftover worktrees after crashes. Add a cleanup sweep on runner start.

#### T1.8 · GitHub App and draft pull request link · M

- **Outcome.** A GitHub App registered through the manifest flow, installed on this repository, that pushes a run's branch, opens a draft pull request linked to the item, and shows the pull request's state and check results on the card, read by the event delivery mode R0.8 recommends (conditional polling by default).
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

- **Outcome.** The mitigations from T0.6 that apply to the prototype, implemented and tested on the runner image used for the public dogfood. At minimum: only items carrying the maintainer authorization label from T0.2 may enter an agent stage; Build runs receive no secrets except the model key, which repository code cannot obtain; network egress is limited to an allowlist on every tool path the run has; web tools that the stage cannot govern are disabled; no local MCP server runs except the runner's own; repository-controlled runtime configuration is replaced by the prepared configuration of T1.7; skills are referenced by commit SHA.
- **Scope.** In: the controls the threat model assigns to PH1, tested separately for each tool path: shell commands and their children, the runtime's web tools, local MCP servers, and hooks and helper processes. Out: the egress proxy of T3.2b, which supersedes the egress control here (unless D-11 brings it forward).
- **Requirements.** Enabler: the PRD's security requirement and supply-chain risk; required by D-11 before running in public.
- **Depends on.** T0.2, T0.6, T1.6, T1.7, T1.17, R0.11.
- **Acceptance.**
  1. Given an issue opened by a non-maintainer and not carrying the authorization label, when it is moved to an agent stage, then no run starts and the card says why.
  2. Shell path: given a run, when a shell command, and a child process it starts, try to reach a host not on the allowlist, then both connections fail (tested with `curl` and with a script that ignores proxy variables).
  3. Web tools: given a run whose stage does not grant web access, when the agent calls `WebFetch` or `WebSearch` on a non-allowlisted URL, then the call is denied by the permission rules and the denial is in the run log; given a stage that grants `WebFetch` for one domain, a fetch of another domain is denied.
  4. Local MCP server: given the repository declares a local MCP server, then it does not start; the only MCP servers in the run are those the runner configured, listed in the run log.
  5. Hooks and helpers: given a runner-supplied hook and a helper process each try to reach a non-allowlisted host, then the connection fails, or the report from R0.11 records that this path is not confined in the chosen configuration and D-11 references that record.
  6. Credential: given a test script in the repository, when it reads its environment, `/proc/<pid>/environ` of every process it can see, and the credential files in its home directory (including `~/.ssh` and `~/.aws/credentials`), then neither the model key nor any other credential appears in its output.
- **Research.** Verified [S3] that the Claude Code sandbox wraps shell commands and their children only, that `WebFetch` and `WebSearch` follow tool permission rules instead, that hooks, local MCP servers, LSP servers and helpers run with the launching user's access, and that default reads include credential files. Verified [S1, S5] for the runtime-specific settings. The configuration per tool path comes from R0.1 and R0.11.
- **Main risk.** Prompt injection through permitted content (an approved issue quoting attacker text) is not fully preventable. The egress allowlist and missing secrets limit the damage.

#### T1.12 · Gate replay corpus · enabler · M

- **Outcome.** A set of at least 30 historical pull requests from open-source repositories with a known defect (later reverted, or fixed by a follow-up), each stored with the base commit, the defective candidate commit (the pull request's head as merged), the work item text, and a defect label describing the known defect and where it is. The corpus also holds at least 10 clean controls, stored the same way, taken from merged pull requests in the same repositories that were not reverted or fixed by a follow-up within 90 days. The later fixing commits and the defect labels are stored apart from what Verify sees. Used by T5.11 to measure whether Verify catches bad work.
- **Scope.** In: selection criteria, the corpus, the label store, a loader that presents Verify with the item text, the base and the candidate only. Out: running it (T5.11).
- **Requirements.** Enabler: the PRD's differentiation hypothesis 2 (gates make agents trustworthy) has no test that works with small live numbers; `docs/plan-validation.md` section 3 identifies this gap.
- **Depends on.** T0.3.
- **Acceptance.**
  1. The corpus has at least 30 defective entries from at least 5 repositories and at least 10 clean controls, each with a licence compatible with redistribution.
  2. Given an entry, when the loader prepares it, then the workspace contains the candidate commit checked out on top of its base and the item text, and contains neither the defect label, nor the fixing commit, nor any marker that tells defective entries from clean controls (checked by a test that searches the prepared workspace and its git history for the label text and the fixing SHA).
- **Research.** None needed.
- **Main risk.** Defects that only show in production are invisible to any gate. Record the defect type so results can be split.

#### T1.13 · Run the public dogfood and report · enabler · S

- **Outcome.** Two consecutive weeks of this project's own work run through the prototype, and a report listing every item, run, outcome, cost, human intervention and incident.
- **Scope.** In: operating the dogfood, collecting data, writing the report. Out: fixing what it finds (feeds PH2 and later).
- **Requirements.** Enabler: the PRD's release 0 exit criterion.
- **Depends on.** T1.1 to T1.11, T1.14, T1.17, D-11.
- **Acceptance.** The report meets exit criterion 2 of this phase and lists every security-relevant event, including blocked egress attempts.
- **Research.** None needed.
- **Main risk.** Dogfood tests delegation, not the evidence-gate bet, because gates are not in the PRD's release 0 scope. See proposed change 7 and decision D-13.

#### T1.14 · Start a run on stage entry · S

- **Outcome.** When a maintainer-authorized item enters an agent stage (by a card move on the board, or by the stage label from T0.2 if D-3 is attach-first), exactly one run of the stage's agent role starts on the local runner. This is the slice of B1 and T3.10 that PH1's exit criterion needs; T3.10 extends it.
- **Scope.** In: the stage-entry trigger, the authorization check (the T0.2 label applied by a maintainer, recorded with who applied it and the item revision at that moment), idempotency per entry, the "why no run" message on the card. Out: manual assignment to an agent role, the blocking rule, routing to self-hosted runners by label and the 30-second start target (all T3.10).
- **Requirements.** B1 (slice). Also a slice of T3.10.
- **Depends on.** T0.2, T1.3, T1.4, T1.5, T1.11, R0.10.
- **Acceptance.**
  1. Given an authorized item, when its stage-entry event is delivered twice (a replayed event), then exactly one run exists for that entry.
  2. Given an item without the authorization label, or with a label applied by someone without maintainer access, when it enters an agent stage, then zero runs start and the card names the reason.
  3. Given an item whose text is edited after authorization and before the run starts, then no run starts until a maintainer authorizes the new revision, and the run record names the revision it was authorized at.
- **Research.** None needed beyond R0.10 for the attach-first variant.
- **Main risk.** An item changed after authorization. Acceptance 3 makes that visible instead of silent.

#### T1.17 · Run container isolation and credential separation · M

Scheduled in PH1 so that public dogfooding runs in a container; the ID is kept from the T3.2 split.

- **Outcome.** Each run executes in its own ephemeral, unprivileged container with only its worktree mounted read-write, the prepared configuration from T1.7 mounted read-only, a read-only root file system, all Linux capabilities dropped, and a tmpfs scratch area. Secrets the agent role grants reach only the runtime process, in the way R0.11 shows repository code cannot read them. Nothing is written to disk in the worktree or exported to the build environment. The runtime's own sandbox is on or off inside the container as R0.11 recommends, and the lost controls are recorded.
- **Scope.** In: container lifecycle on the runner, mounts, tmpfs, secret injection, cleanup, the R0.11 configuration. Out: the egress proxy and domain allowlist (T3.2b), the multi-run runner service (T3.1), virtual-machine isolation.
- **Requirements.** B4 (workspace and secrets).
- **Depends on.** T1.5, T1.7, R0.1, R0.2, R0.11.
- **Acceptance.**
  1. Given a run container, when a process inside it lists and writes the file system, then no host path outside the worktree and the tmpfs is writable, and no other run's worktree is visible.
  2. Given a secret granted to agent role A, when a test script in the repository, running inside a run of agent role A, reads its environment, `/proc/<pid>/environ` of every process it can see, and the files in its home directory, then the runtime's model credential does not appear; and when it runs inside a run of agent role B, then none of role A's secrets appear.
  3. When a run finishes or crashes, its container is removed within 5 seconds, verified by listing the runner's containers.
- **Research.** Verified [S3] that bubblewrap fails to start inside an unprivileged container because it cannot mount `/proc`, and that `enableWeakerNestedSandbox` considerably weakens security. Verified [S5] that `CODEX_API_KEY` is an environment variable and that OpenAI advises against job-level key variables where repository code runs. Behavior on the target image comes from R0.11.
- **Main risk.** Repository tests that need Docker-in-Docker. Document that container-building tests need a dedicated runner label, and keep them out of agent runs.

#### R1.1 · Evidence provenance · research · S (2 days)

- **Question.** Can each gate input (a check result, an evidence record, a reviewer verdict) be tied to its producer, the candidate head commit, the acceptance-criteria revision and the policy revision, so that a delayed result or changed criteria can never authorize an old transition?
- **Why it matters.** Draft v0.1's T5.1 accepted a check by name and evidence by type. A same-named check from another producer, or a passing result for an older commit arriving after a new push, could advance an item. Branch protection accepts `successful`, `skipped` and `neutral` checks [S20], so GitHub's own rule is weaker than the gate needs.
- **Outcome.** A report and a fixture, built on the R0.8 test installation: for each gate input type, the fields that identify its producer (GitHub App ID or workflow identity for checks, agent identity and run for verdicts), how the head SHA, criteria revision and policy revision are recorded, and the decision rule. The fixture replays three cases: an old passing result arriving after a new push; criteria edited after a verdict; a same-named check from a different producer.
- **Acceptance.** In each of the three fixture cases the item stays in its stage, with logs. Any case the report cannot resolve is listed as blocking T5.1 and T5.2 (and T1.15 on the alternative track).
- **Depends on.** R0.8.
- **Research status.** Verified [S13] that only GitHub Apps can create check runs, and [S20] for the conclusions branch protection accepts. How each producer is identified on the wire is assumed → this task.
- **Main risk.** Some CI systems do not expose a stable producer identity. Then the gate accepts only producers that do, and says so.

---

### PH2 · MVP core: work graph, board and API

**PRD release phase:** 1. MVP.

**Goal.** Complete the P0 tracker requirements and expose every human action through an API and a CLI, as the PRD's agent persona requires.

**Entry conditions.** PH1 exit criteria met. D-3 recorded; if D-3 is attach-first, apply the task changes listed for that option in section 4 before starting. D-13 recorded; if it adopts the eight-week experiment, the tasks listed under "What waits" in the alternative track start only after the experiment's review.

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
- **Scope.** In: seed data, the benchmark, the CI job, running on the reference machine specified in T1.3. Out: optimization work, which happens in the tasks that cause regressions.
- **Requirements.** Enabler for the PRD's performance requirement (under 100 ms at p95, 5,000 items in under 1 second).
- **Depends on.** T1.3, T2.3.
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

**Entry conditions.** PH2 exit criteria met. R0.1, R0.2, R0.6, R0.9 and R0.11 reports filed. T1.17 done in PH1.

**Exit criteria.**

1. Every acceptance criterion of T3.1, T3.2b and T3.3 to T3.11 passes.
2. The same work item runs to a draft pull request under each runtime on a self-hosted runner, with the same board experience.
3. The adapter contract suite (T3.5) passes against the pinned versions of both runtimes.

#### T3.1 · Self-hosted runner service · M

- **Outcome.** A runner packaged as a container image that a team runs on its own server or CI machine, with a configurable number of concurrent runs (each in a T1.17 container), labels for routing (for example `gpu` or `linux`), and graceful drain.
- **Scope.** In: packaging, concurrency, labels, drain, version reporting, an upgrade path. Out: autoscaling.
- **Requirements.** B3 (self-hosted, P0).
- **Depends on.** T1.5, T1.17.
- **Acceptance.**
  1. Given a runner with concurrency 3 and 5 queued runs, then exactly 3 run at once and the other 2 start as slots free.
  2. Given a drain command, then the runner accepts no new runs and exits after the current ones finish.
  3. Given an agent role that requires label `linux`, then it is only assigned to runners with that label.
- **Research.** None needed.
- **Main risk.** Runner and control-plane version skew. Reject runners older than a minimum version.

#### T3.2 · Run isolation (split)

T3.2 is split. T1.17, container isolation and credential separation, is defined and scheduled in PH1. T3.2b, the egress proxy, follows.

#### T3.2b · Per-run egress proxy and domain allowlist · M

- **Outcome.** Each run container attaches to an internal network with no default route out. All outbound traffic must pass a proxy on the runner host that enforces the agent role's domain allowlist, refuses connections to private, loopback and link-local addresses (including `169.254.169.254`) even for an allowlisted name that resolves to one, and records every allowed and refused host on the run.
- **Scope.** In: the internal network, the proxy, allowlist matching per run, refusal of private address resolution, run records for refusals. Out: TLS interception, non-HTTP protocols (git over SSH is not supported; remotes use HTTPS with the installation token from T1.8).
- **Requirements.** B4 (network policy), D3 (egress as the hard boundary).
- **Depends on.** T1.17, T3.1, R0.3.
- **Acceptance.**
  1. Given a run with allowlist `["api.anthropic.com", "github.com"]`, when a process inside the container requests `https://example.com` through the proxy, then the proxy refuses it and the run record names `example.com`.
  2. Given the same run, when a process bypasses the proxy (`curl --noproxy '*' https://example.com`, or a raw socket to an IP address), then the connection fails within 3 seconds; the run record shows a network drop with no hostname, distinguished from a proxy refusal.
  3. Given an allowlisted hostname that resolves to `127.0.0.1` or `169.254.169.254`, when a process connects to it, then the proxy refuses the connection.
- **Research.** Verified [S3] that the Claude Code sandbox controls network through a proxy with `allowedDomains` and covers shell commands only, so it cannot be the boundary for the whole run. The container network design is the project's own; R0.11 tests the target image.
- **Main risk.** Tools that need non-HTTP protocols. Document the limitation; a stage that needs them runs without agent write access.

#### T3.3 · Durable run orchestration · enabler · M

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
- **Depends on.** R0.2, T1.6, T1.17, T3.2b.
- **Acceptance.**
  1. Given the same work item used to test the Claude Code adapter, when it runs under Codex, then the board shows the same kinds of events (steps, tool calls, messages, cost) and opens a draft pull request.
  2. Given a repository with a `.codex/` configuration that adds an MCP server and an `.agents/skills` folder with an unbound skill, when the adapter runs, then that server is not started and that skill is not in the run's skill list.
  3. Given a Codex session resumed with `codex exec resume`, then the run record charges only the tokens of the new segment, by the same once-per-segment rule as T1.6.
- **Research.** Verified [S5] for `codex exec`, `--json`, `--sandbox`, trust and resume. Hook behavior, `.agents/skills` loading and `usage` across resume from R0.2 and R0.7.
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
- **Research.** Assumed → R0.2: the shape of the plan-update items in Codex's `--json` stream (S5 mentions plan updates but gives no schema).
- **Main risk.** The "plan" is not a standard event in either runtime. Derive it from plan-update items where R0.2 finds them usable and from the first agent message otherwise.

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
- **Research.** Verified [S1] that Claude Code can resume from a `.jsonl` transcript path on the same machine. Resume on the engineer's machine, with a different workspace path, assumed → R0.9 for both runtimes.
- **Main risk.** Transcripts can contain secrets printed by tools. Scrub before download, using the same redaction as traces.

#### T3.9 · Agent asks a human · M

- **Outcome.** An agent can ask a blocking question through a myDevToDos tool. The question appears on the card and in the asker's team inbox. The control plane persists the question; the tool call returns at once with "question recorded"; the runner ends the turn and pauses the run as T3.7 defines, releasing compute. When a person answers, the run resumes in the same session with the answer. No hook, tool call or process stays open during the wait, so hook timeouts (600 seconds by default in Codex [S6]) do not bound it.
- **Scope.** In: the first version of the myDevToDos MCP server (transport, authentication with the run's credential, protocol versions from R0.5) with the ask tool as its only tool; the inbox; notification in the web app; resume on answer; a timeout rule. Out: the other work tools, which T4.9 adds to this server; Slack delivery (T5.10).
- **Requirements.** B7. The server skeleton is the first part of D1, which T4.9 and T4.10 complete.
- **Depends on.** R0.5, T3.3, T3.7.
- **Acceptance.**
  1. Given a run that calls the ask tool, then within 5 seconds the card shows the question and the run's status is "waiting for answer".
  2. Given the run is waiting, then its runner slot is free and no runtime process for it exists on the runner.
  3. Given an answer posted 2 hours later, then the run resumes in the same session and its next turn includes the answer.
- **Research.** Verified [S6] for the Codex hook timeout default. Verified [S10, S11] for the protocol; client versions from R0.5.
- **Main risk.** Agents asking too often. Record question counts per agent role for later tuning.

#### T3.10 · Assign to an agent role, or auto-assign on stage entry · S

- **Outcome.** A person can assign an item to an agent role, and a stage configured with an agent role starts a run on a self-hosted runner when an item enters it.
- **Scope.** T1.14 already covers the stage-entry trigger, maintainer authorization, idempotency per entry and the re-authorization rule on a local runner. In here: manual assignment to an agent role from the board, API and CLI; the blocking rule from T2.5; routing to self-hosted runners by label (T3.1); the PRD's 30-second run-start target. Out: triggers from outside events (T7.9).
- **Requirements.** B1.
- **Depends on.** T1.14, T2.5, T3.1.
- **Acceptance.**
  1. Given a stage with agent role "Implementer", when an unblocked, authorized item enters it, then a run of that agent role starts within 30 seconds on a self-hosted runner (the PRD's run-start target).
  2. Given a person assigns an item to agent role "Implementer" through the CLI, then a run starts with the same authorization and idempotency checks as T1.14.
- **Research.** None needed.
- **Main risk.** None notable.

#### T3.11 · Concurrency load test and measured target · enabler · M

- **Outcome.** A load harness that drives many simultaneous runs through the control plane with a stub adapter (no model calls), and a published measurement of how many concurrent runs one control plane sustains on stated hardware before run-start time exceeds 30 seconds or event delivery lags by more than 5 seconds. The measurement is the input for the PRD's scale target (proposed change 13).
- **Scope.** In: the stub adapter, the harness, several runner processes, the measurement report. Out: optimization beyond fixing defects the test finds; the v1 target itself, which the owner sets from this number.
- **Requirements.** Enabler for the PRD's scale requirement (500 concurrent runs per workspace at v1, horizontal scaling of runners), which no task in Draft v0.1 covered.
- **Depends on.** T3.1, T3.3, T3.10.
- **Acceptance.**
  1. The report states the hardware, the number of runners, and the highest concurrency at which p95 run-start time stays under 30 seconds and p95 event lag under 5 seconds.
  2. Given twice the number of runner processes, the report shows whether the sustained concurrency rises, so horizontal scaling is measured, not assumed.
- **Research.** None needed.
- **Main risk.** A stub adapter hides the cost of real runtimes. Run one real-adapter point at low concurrency for comparison.

---

### PH4 · MVP governance, skills and MCP

**PRD release phase:** 1. MVP.

**Goal.** Agents act under their own identities, within budgets and tool permissions, using pinned skills and a managed tool path, and every action is audited.

**Entry conditions.** PH3 exit criteria met. R0.3, R0.4, R0.5 and R0.7 reports filed. D-7 (API keys or subscriptions) recorded.

**Exit criteria.**

1. Every acceptance criterion of T4.1 to T4.5, T4.6a, T4.6b and T4.7 to T4.14 passes.
2. The enforcement matrix from R0.3 is published in the docs, with each row marked "enforced", "best effort" or "not enforced", its failure behaviour per runtime, and whether it may carry "require approval".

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
- **Depends on.** T1.17, T2.10.
- **Acceptance.**
  1. A stored key never appears in API responses, logs or traces after it is saved (tests scan all three).
  2. Given a rotated key, the next run uses the new key and running runs are unaffected.
- **Research.** None needed.
- **Main risk.** None beyond secret handling.

#### T4.3 · Per-run cost in tokens and currency · M

- **Outcome.** Every run records tokens in and out per model and a currency cost, computed from a price table the admin can edit, with the source of each figure recorded (runtime-reported estimate or computed from tokens). Each runtime observation is stored raw, and only the new spend it represents is charged, once per session segment (the rule T1.6 introduced, extended to both runtimes and to every pause, resume, redirect and takeover).
- **Scope.** In: cost capture for both runtimes, raw observations and charges per segment, the price table, per-run and per-item totals. Out: dashboards (G6, T9.15).
- **Requirements.** G2 (cost tracking), PRD gap 6.
- **Depends on.** R0.7, T3.4, T3.7.
- **Acceptance.**
  1. Given a Claude Code run, then each segment's record holds the raw `total_cost_usd` and the charged amount (raw minus the previous segment's raw value for that session), labelled "runtime estimate" [S1]. Given a run paused and resumed three times, then the item total equals the last raw value of the session, not the sum of raw values.
  2. Given a Codex run, then its cost record contains token counts from the `turn.completed` usage fields and a currency figure computed from the price table [S5], charged once per segment.
  3. Given a run whose runtime reports no usage (for example a subscription login, if D-7 allows it), or a segment that crashed before reporting, then the record says "cost unknown" for that segment, never zero, and the item total is marked incomplete.
- **Research.** Verified [S1, S5] for the reported fields and [S1] that totals after resume are cumulative. Price-table currency accuracy and crash-segment reporting assumed → R0.7.
- **Main risk.** Both figures are estimates that can differ from the bill [S1]. Say so in the UI.

#### T4.4 · Budgets and hard stops · M

- **Outcome.** Admins set spend limits per workspace, team, agent role and work item. A run that would exceed any limit stops, and new runs under an exhausted limit do not start.
- **Scope.** In: limits, an atomic reservation of budget at each segment start across all limits that apply, enforcement during the run, a pre-run estimate, an alert at 80%. Out: forecasting.
- **Requirements.** G3.
- **Depends on.** T4.3.
- **Acceptance.**
  1. Given an item budget of $1.00 with $0.70 already charged, when a Claude Code segment starts or resumes, then it is launched with `--max-budget-usd` set to the remaining $0.30 minus the configured headroom (default from R0.7's measured overshoot), never to the session total plus the remainder, because restored totals do not count toward the cap and spend can pass it [S18].
  2. Given two runs that start at the same moment against $0.50 remaining on a team budget, then the sum of their reservations never exceeds $0.50, and the second run waits or is refused with the budget named.
  3. Given a Codex run, when its computed cost crosses its reservation, then the control plane cancels it within one turn.
  4. Given an exhausted team budget, when an item enters an agent stage, then no run starts and the card says which budget is exhausted.
- **Research.** Verified [S1, S18] for `--max-budget-usd`, restored totals and overshoot. Codex has no equivalent flag in the pages read; enforcement by cancelling after a turn is assumed adequate → confirm in R0.7.
- **Main risk.** Both stops are soft at the edge: Claude Code can pass its cap [S18] and Codex stops per turn, not per token. Headroom and reservations limit the overshoot; the UI says "hard stop at run level, overshoot possible within a turn".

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

#### T4.6a · Tool permission policy: syntax, model and validation · M

- **Outcome.** The pipeline file grants each agent role and stage a list of tools as allow, deny or require-approval. The control plane parses it into one normalized policy model with a revision number, validates it against the R0.3 matrix, and records every decision made under it in the audit log. A grant that the matrix says cannot be enforced on a path is rejected or downgraded with a visible warning.
- **Scope.** In: the grant syntax, the normalized model, the policy revision, validation against R0.3, decision logging, the docs page of the enforcement matrix. Out: compiling the model into runtime and gateway configuration (T4.6b), the approval flow (T4.13).
- **Requirements.** D3.
- **Depends on.** R0.3, T1.4, T4.5.
- **Acceptance.**
  1. Given a pipeline file with a require-approval grant on a tool path that R0.3 marks "cannot withhold", when it is pushed, then validation rejects it with the path named, and the previous valid policy stays active.
  2. Given any policy change, then the new policy revision number is recorded and every later decision record names it.
  3. The docs page lists each tool path, its enforcement point, its failure behaviour per runtime and whether it is fail-closed, generated from R0.3.
- **Research.** Verified [S2, S6] for the failure behaviour recorded in R0.3. Nothing else is claimed here.
- **Main risk.** The PRD says policy is "evaluated before each tool call". For Codex hosted tools and fail-open hooks, it is not. See proposed change 3.

#### T4.6b · Tool permission enforcement in the runtimes and the gateway · M

- **Outcome.** The control plane compiles the T4.6a policy into each runtime's launch profile and into gateway rules (T4.11). Claude Code: managed-settings permission rules and `PreToolUse` hooks with `onFailure: "block"`, a `PreSkillShellCommand` hook, and `disableSkillShellExecution`. Codex: a managed `PreToolUse` hook under `allow_managed_hooks_only`, with hosted web search off when the stage does not grant it. The acceptance cases are generated from the R0.3 matrix, row by row, including failure cases.
- **Scope.** In: compilers for both runtimes and the gateway, generated test cases, audit records naming the rule. Out: the approval flow (T4.13), runtimes after the first two (PH8).
- **Requirements.** D3.
- **Depends on.** T4.6a, T4.11, R0.1, R0.2, T3.4.
- **Acceptance.**
  1. Given an agent role that denies `Bash(git push*)`, when a run under either runtime tries `git push`, then the call is blocked and an audit record names the rule and the policy revision.
  2. Given a deny on an MCP tool, when a run calls it, then it is blocked in the runtime and at the gateway.
  3. Failure, Claude Code: given the policy hook is made to crash, and separately to exceed its timeout, when a denied call is attempted, then the call is blocked.
  4. Failure, Codex: given the policy hook is made to crash or time out, when a denied call is attempted, then the run record shows the outcome, and if the call ran, the R0.3 row for that path is marked "best effort" and the container (T1.17) or egress proxy (T3.2b) boundary is shown to hold for the same action.
  5. Skill-injected commands: given a pinned skill containing an injected command the stage does not allow, when it loads in Claude Code, then the command does not run, and the audit record names `PreSkillShellCommand` or `disableSkillShellExecution`.
- **Research.** Verified [S2] that a failed or timed-out hook lets the action run unless `onFailure: "block"` is set (command and HTTP handlers from v2.1.295, MCP-tool handlers from v2.1.328). Verified [S4] that `PreToolUse` does not fire for skill-injected commands and that `disableSkillShellExecution` exempts bundled and managed skills. Verified [S6] that Codex hooks can fail open and skip hosted tools. The working profiles come from R0.1 and R0.2.
- **Main risk.** If pinned skills are delivered as managed skills, `disableSkillShellExecution` does not cover them [S4]; then `PreSkillShellCommand` and import review (T4.7) are the only controls. Choose the delivery path in T4.8 with that in mind.

#### T4.7 · Git-backed skill registry · M

- **Outcome.** Admins add skills from git repositories. Each skill is a folder in the Agent Skills format, validated on import, and stored with its source repository URL, commit SHA and a content hash.
- **Scope.** In: import, validation against the spec, listing, provenance record, re-import of a newer commit as a new version. Out: review and dry run of skill changes (C4, T8.6a, T8.6b), sharing across workspaces (C7).
- **Requirements.** C1.
- **Depends on.** T2.7.
- **Acceptance.**
  1. Given a skill whose `name` does not match its folder, when imported, then it is rejected with the spec rule quoted [S9].
  2. Every stored skill version shows the repository URL and the full commit SHA it came from.
  3. Given the source repository later changes the skill, then the stored version is unchanged until an admin imports the new commit.
  4. Given a skill whose `SKILL.md` contains commands injected as it loads, when it is imported, then the import lists each such command for the admin and the skill is stored as "needs review" until an admin accepts them.
- **Research.** Verified [S9] for the format and validation rules. Verified [S4] that a skill can inject shell commands that run as it loads.
- **Main risk.** Skills include scripts [S9]. Import must never execute them.

#### T4.8 · Bind and pin skills; materialize for each runtime · M

- **Outcome.** Agent roles and stages bind skill versions by commit SHA. Before the runtime starts, the runner writes each bound skill into the prepared skill directory of T1.7, at the location each runtime reads, and only then mounts that directory read-only. Repository skills the run is not allowed to use never enter the prepared directory. Runs that use skills never use bare mode, which gives the runtime no list of available skills [S1].
- **Scope.** In: binding, pinning, materialization into the prepared `.claude/skills/` for Claude Code [S4] and `.agents/skills/` for Codex [S8], the choice of delivery path given T4.6b's note on managed skills, handling of repository-provided skills per the threat model. Out: runtimes other than the two MVP ones (C3, T8.5).
- **Requirements.** C2. Partly delivers C3 for the two MVP runtimes, because Codex cannot use a skill unless it is in its own folder.
- **Depends on.** R0.4, T4.7, T1.7, T1.17.
- **Acceptance.**
  1. Given an agent role bound to skill S at SHA X, when a run starts under either runtime, then the prepared directory contains S exactly as stored at X (content hash matches).
  2. Given the same run and an item that matches S's description, then the transcript shows S activated and, if S has a permitted script, that the script ran. A hash match alone does not pass this criterion.
  3. Given an unbound skill in the repository's `.claude/skills`, in its `.agents/skills`, or in the main checkout of a linked worktree, when a run starts, then that skill is absent from the run's skill list and never activates (unless the pipeline allows repository skills).
  4. Changing a binding affects only runs that start after the change.
- **Research.** Verified [S4, S8, S9] for locations and format, [S4] for the worktree fallback to the main checkout's skills, and [S1] that bare mode gives no skill list. Behavior across runtimes and the `.agents/skills` negative case from R0.4.
- **Main risk.** Pinning by SHA is the PRD's security control for C2; any path that loads a skill from elsewhere defeats it.

#### T4.9 · myDevToDos MCP server: work tools · M

- **Outcome.** The myDevToDos MCP server that T3.9 started with the ask tool, extended with board, item and run actions as tools (read item, list items, create and edit items, post plan, check a criterion, attach evidence), using the same permissions as the API.
- **Scope.** In: those tools on the existing server, protocol versions chosen in R0.5, authentication with agent or personal tokens. Out: the server skeleton and ask tool (T3.9), policy and admin tools and scoped modes (T4.10).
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
- **Depends on.** T4.9, T4.6a.
- **Acceptance.**
  1. Given a read-only connection, when it lists tools, then no write tool appears.
  2. Given a connection scoped to item X, when it reads item Y, then it gets a not-found error.
- **Research.** None beyond R0.5.
- **Main risk.** None notable.

#### T4.11 · MCP gateway: registration, routing and logging · M

- **Outcome.** Admins register remote and local MCP servers once. Runs reach them only through the gateway, which applies tool permissions, records each call in the audit log, and gives each run its own short-lived gateway credential.
- **Scope.** In: registration, the proxy for both protocol generations from R0.5, per-run credentials, permission checks, audit records, runtime configuration pointing at the gateway (`--mcp-config` for Claude Code [S1]). Out: upstream OAuth (T4.12), static upstream secrets (T4.14), full argument logging with redaction (D5, T8.8).
- **Requirements.** D2 (part).
- **Depends on.** R0.5, T4.6a, T4.5.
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

- **Outcome.** A tool marked "require approval" is withheld by a component that survives the wait, never by a hook held open. When the run calls it, the gateway (or another trusted executor the control plane runs) refuses to execute, persists the request with the tool, the exact arguments and the run, and returns "approval requested"; the runner ends the turn and pauses the run (T3.7), releasing compute. An approver answers on the card. On approval, the control plane issues a single-use grant bound to the run, the tool and a hash of the exact arguments, and resumes the run; the gateway executes the action once when the run re-issues the identical call. On denial or timeout, the run resumes with a denial. Approvals are promised only on tool paths that R0.3 marks as able to withhold an action; T4.6a rejects require-approval elsewhere.
- **Scope.** In: the persisted request, the single-use grant, pause and resume around it, timeouts, audit records, routing protected actions that would otherwise run inside the runtime (for example `git push` or a deploy) through a gateway tool so they can be withheld. Out: Slack approval (T5.10); approvals on built-in runtime paths that cannot withhold an action through a timeout.
- **Requirements.** D3 (approval).
- **Depends on.** T4.6a, T4.6b, T4.11, T3.7, T3.9, T2.10.
- **Acceptance.**
  1. Given a tool marked require-approval, when a run calls it, then the card shows the call and its arguments, the tool has not executed, and within 30 seconds the run is paused with its runner slot free.
  2. Given an approval granted 2 hours later, then the run resumes and the action executes exactly once; a second identical call with the same grant is refused.
  3. Given an approval, when the run calls the same tool with different arguments, then the gateway refuses it and asks again.
  4. Given an approver denies it, or no answer arrives within the configured timeout, then the run resumes with a denial message, the action has not executed, and the audit log records who denied it or that it timed out.
- **Research.** Verified [S6] that in Codex `permissionDecision: "ask"` is parsed but not supported and the call continues, that `PermissionRequest` fires only for commands that need approval, and that hook timeouts default to 600 seconds and a timed-out hook can let the call run. Verified [S2] that a failed or timed-out Claude Code hook lets the action run unless `onFailure: "block"` is set. The long-polling `PreToolUse` design proposed in review 1 is rejected for these reasons. The Claude Code `PreToolUse` default timeout is assumed → R0.1.
- **Main risk.** Teams expect approvals on any tool. The docs and the pipeline validator say plainly which paths support it (from R0.3).

#### T4.14 · Static upstream secrets for MCP servers and pinned skills · M

- **Outcome.** Admins store static API keys and other secrets for upstream MCP servers that do not use OAuth, encrypted at rest. The gateway attaches them to upstream calls; they never enter the run. A pinned skill that declares it needs an upstream secret reaches the upstream service through a gateway tool that holds the secret. A skill whose scripts need the raw secret in the run's own processes is flagged at binding and needs an admin to accept, in writing, that the run can read that secret.
- **Scope.** In: secret storage, rotation, attachment by the gateway, the per-skill declaration and the acceptance record, audit records. Out: OAuth upstreams (T4.12), external secret managers (later).
- **Requirements.** D2 ("managed OAuth and secrets": the secrets part, which no v0.1 acceptance criterion covered).
- **Depends on.** T4.2, T4.8, T4.11.
- **Acceptance.**
  1. Given a non-OAuth upstream MCP server registered with a static API key, when a granted run calls one of its tools, then the call succeeds, and the run's configuration, environment, files and transcript contain no part of the key (checked by a test that searches all four).
  2. Given the key is rotated, then the next call uses the new key and no running run restarts.
  3. Given a pinned skill that declares a raw secret, when it is bound to an agent role, then binding is refused until an admin records the acceptance, and the acceptance names the secret and the agent role.
- **Research.** Verified [S12] that the gateway cannot pass an agent's token upstream and holds upstream credentials itself.
- **Main risk.** Skills written to read keys from the environment. The declaration makes them visible; the default is refusal.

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

- **Outcome.** The pipeline file defines exit gates per stage: required checks (by name and by expected producer), required evidence types, and required approver (a member with the approver flag). A required check passes only with the explicit conclusion `success` from its expected producer. Every gate decision is bound to the expected producer of each input, the item's current head commit, the acceptance-criteria revision and the policy revision (T4.6a), as R1.1 specifies; an input bound to anything else does not count. The control plane evaluates gates on every relevant event, and every path that moves an item (board, API, CLI, MCP, GitHub sync) goes through the same decision. Each gate's status is shown on the card.
- **Scope.** In: gate syntax, producer binding, evaluation, status display. Out: Done enforcement and overrides (T5.3).
- **Requirements.** F1.
- **Depends on.** R1.1, T1.4, T2.10, T4.6a, T5.6.
- **Acceptance.**
  1. Given a stage requiring check `test` and evidence type `test-report`, when `test` passes but no report is attached, then the gate shows "evidence missing: test-report".
  2. Given a required check that concluded `skipped` or `neutral`, then the gate shows it as not passed, with the raw conclusion, unless the pipeline explicitly accepts that conclusion for that check, because branch protection accepts `successful`, `skipped` and `neutral` [S20] and Actions treats `neutral` as success for dependent checks [S14].
  3. Given a check named `test` with conclusion `success` from a producer other than the expected one, then the gate does not count it and names the unexpected producer.
  4. Given an item in Verify whose gate passed on commit A, when a new commit B is pushed and then a passing result for A arrives, and someone tries to advance the item, then the item stays in Verify and the gate shows "waiting for results on B".
  5. Given the acceptance criteria or the policy change after a gate passed, then the gate is re-evaluated and shows not passed until inputs bound to the new revision arrive.
- **Research.** Verified [S14, S20]. Producer identification from R1.1.
- **Main risk.** Teams will want gates to read many evidence types. Start with checks, a test report, a diff summary, a preview link and a reviewer verdict.

#### T5.2 · Evidence model and evidence panel · M

- **Outcome.** Evidence records (test results, diff summary, preview link, screenshots, reviewer verdict, logs) attached to an item by runs, CI or people, each with its producer identity, the head commit it applies to, the acceptance-criteria revision, the policy revision and its time, shown in a panel on the card.
- **Scope.** In: the evidence model with the R1.1 binding fields, attaching through API and MCP, the panel, marking evidence stale when its commit or revisions are superseded. Out: mapping evidence to criteria (F5, T7.5).
- **Requirements.** F2.
- **Depends on.** R1.1, T4.9, T2.6.
- **Acceptance.**
  1. Given a run attaches a test report through the MCP tool, then the panel shows it with the run, agent role, head commit and criteria revision it was attached under.
  2. A person can verify any evidence item's source in one click (link to the CI run, commit or file).
  3. Given a new commit is pushed, then every evidence item bound to the previous commit is shown as stale and no gate counts it.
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

- **Outcome.** The control plane keeps current state of linked repositories, branches, pull requests, check runs and reviews, through conditional polling by default and webhooks where the install has a public URL, at the intervals R0.8 measured for the install's size.
- **Scope.** In: event intake, deduplication, catching up after downtime. Out: changes written back to GitHub (T5.5).
- **Requirements.** E1 (part).
- **Depends on.** R0.8, T1.8.
- **Acceptance.**
  1. Given a review submitted on a linked pull request, then the card shows the reviewer and verdict within 1 minute (webhooks) or the polling interval R0.8 recommends for the install's size.
  2. Given the control plane down for an hour, when it restarts, then it catches up on all pull request events from that hour within the catch-up time R0.8 measured, without exceeding the installation's primary rate limit.
  3. Given polling, then every repeated request is conditional and authenticated, and the poller waits at least the `x-poll-interval` a response names (checked by a test against a recorded GitHub fixture).
- **Research.** Verified [S13]; [S19] for installation rate limits; [S21] that authenticated conditional requests answered `304` do not count against the primary limit. Intervals and catch-up time from R0.8.
- **Main risk.** Secondary rate limits [S19] are not visible in advance. Back off on `403` or `429` as GitHub documents.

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
  2. Given a job concluded `skipped`, `neutral` or `stale`, then the stored evidence keeps the raw conclusion string and the producer (GitHub App or workflow identity), and the panel shows that conclusion, never "success" [S14, S20].
- **Research.** Verified [S13, S14, S20]. Reading GitHub deployments is assumed standard → confirm in R0.8.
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

#### T5.11 · Run the gate replay benchmark · enabler · M

- **Outcome.** The default pipeline's Verify stage run blind against the T1.12 corpus (defective candidates and clean controls mixed, defect labels hidden), and the same corpus run through the do-it-yourself baseline from T0.5, with the share of known defects caught, the false-rejection rate on clean controls, and the cost per item, published side by side. A catch counts only when the verdict identifies the known defect.
- **Scope.** In: one run of the benchmark per runtime, one run of the baseline, scoring against the hidden labels by a person or script that did not see the verdicts being produced. Out: tuning (feeds PH7).
- **Requirements.** Enabler: produces the only gate-quality number not swamped by small live samples (`docs/plan-validation.md` section 3).
- **Depends on.** T0.5, T1.12, T5.7.
- **Acceptance.**
  1. The published result lists, per runtime and for the baseline, the catch rate on defective candidates, the false-rejection rate on at least 10 clean controls, and the total cost.
  2. A defective candidate rejected for a reason other than its known defect is recorded as "rejected, defect not identified" and does not count as a catch. The scoring rule (what counts as identifying the defect) is written before the run and published with the result.
- **Research.** None needed.
- **Main risk.** A low catch rate here is a finding, not a failure of the task. It feeds the kill criteria in section 4.

---

### PH6 · MVP release and private alpha

**PRD release phase:** 1. MVP.

**Goal.** A team installs the product on infrastructure it controls in under 15 minutes, and five design-partner teams use it.

**Entry conditions.** PH5 exit criteria met. D-6 (telemetry) recorded. D-14 (exit thresholds) recorded before any partner data is collected. Data agreements signed with the first partners (T0.7b).

**Exit criteria.**

1. The PRD's release 1 exit: 5 design-partner teams run 50 or more agent runs a week each, on infrastructure they operate. Autonomy rate above 30%. These are the defaults of D-14; if the owner records other thresholds before data collection, they replace these numbers here.
2. Checkable form: the metrics report (T6.5) from each partner shows at least the D-14 run count in each of the last two weeks, and the autonomy rate, computed as defined in T6.5, is above the D-14 threshold across partners.
3. The install-time test (T6.2) passes.
4. The documentation (T6.7) passes its own test: a person who did not build the product reaches a gated pull request from the published pages, without help.

#### T6.1a · Self-hosted install: packaging and TLS · M

- **Outcome.** One install command starts the full product with Docker Compose on a single server, reachable over HTTPS, and prints the one-time owner setup token (T1.1) to the server console.
- **Scope.** In: the Compose bundle, the install command, TLS by default (an automatically issued certificate where the server is publicly reachable, a generated certificate otherwise) with a documented way to bring a certificate, health checks. Out: the first-run page (T6.1b), Kubernetes and Helm (later), high availability.
- **Requirements.** G9, and the PRD's installation requirement.
- **Depends on.** T0.3, T1.1, T3.1.
- **Acceptance.**
  1. Given a fresh Linux server with Docker, when the documented command runs, then within 5 minutes the product is reachable over HTTPS and shows the first-run page.
  2. Given the documented bring-your-own-certificate steps, when they are followed, then the product serves that certificate.
- **Research.** None needed.
- **Main risk.** Automatic certificates fail for servers with no public name. The generated-certificate path must be the documented default for private networks.

#### T6.1b · Self-hosted install: first-run onboarding · M

- **Outcome.** A first-run page walks the owner through claiming ownership with the setup token or preselected identity (T1.1), creating the GitHub App by manifest with the flow built in T1.8, connecting a repository, adding a model key and registering a runner, and picks the event delivery mode R0.8 recommends (conditional polling when the install has no public URL).
- **Scope.** In: the first-run page, reuse of T1.8's manifest flow, the event mode choice, a test run at the end. Out: human usability testing (T6.9a).
- **Requirements.** G9, and the PRD's installation requirement.
- **Depends on.** T6.1a, T1.8, T4.2, R0.8.
- **Acceptance.**
  1. Given the first-run page on an install with no inbound port reachable from the internet, when the owner completes it, then a GitHub App exists for their organization through the manifest flow [S16], events arrive by polling, and a test run starts.
  2. Given the manifest flow is interrupted and its one-hour limit passes [S16], then the page offers a restart and completes on the second attempt.
- **Research.** Verified [S16] for the manifest flow and its one-hour limit. Event delivery mode and its latency from R0.8.
- **Main risk.** Polling latency behind a firewall may exceed what partners expect. R0.8's measured numbers are shown on the page.

#### T6.2 · Install-time test · enabler · S

- **Outcome.** An automated test that installs on a fresh virtual machine and drives the first-run page to a first agent run, timing it, run before each release.
- **Scope.** In: the test and its report, run once on a virtual machine with public inbound access and once on one without. Out: human usability testing (part of T6.9a).
- **Requirements.** Enabler for the PRD's installation requirement and its main adoption metric (time to first delegated run under 15 minutes).
- **Depends on.** T6.1b.
- **Acceptance.** The test fails if, on either machine, the time from start of install to the first run's first event exceeds 15 minutes, excluding a documented wait for the model provider.
- **Research.** None needed. Whether polling behind a firewall fits the 15 minutes is measured in R0.8 first.
- **Main risk.** Automated time is a lower bound on human time. Partner installs are timed too (T6.9a).

#### T6.3 · Upgrades, backup, restore and export · M

- **Outcome.** Documented and tested upgrades between releases with database migrations, a backup and restore command, and a full export of items, runs, skills and configuration.
- **Scope.** In: those four operations. Out: zero-downtime upgrades.
- **Requirements.** G9, and the PRD's portability requirement (full export).
- **Depends on.** T6.1a.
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
- **Depends on.** T6.1a, D-6.
- **Acceptance.**
  1. Given a fresh install, then no telemetry is sent until an admin turns it on (checked by a network capture).
  2. Given telemetry is on, then each payload matches the published field list exactly.
- **Research.** None needed.
- **Main risk.** Opt-in rates will be low, so these numbers will undercount.

#### T6.5 · Metrics report for the MVP exit · PRD gap 5 · M

- **Outcome.** A report each install can generate and a partner can share under the data agreement: runs per week, autonomy rate, gate rejection rate, first-touch merge rate, review latency against the partner's baseline (from T0.7c), cost per merged item, and any further metric D-14 adds (for example live false rejections: items a gate rejected that a human then approved unchanged).
- **Scope.** In: the definitions, the computation from the event log and GitHub data, an export. Out: the insights dashboards (G6, T9.15).
- **Requirements.** PRD gap 5. The MVP exit criterion uses autonomy rate, which the PRD defines for items that passed the readiness check (A5, P1) and which G6 (P1) computes.
- **Depends on.** T4.1, T4.3, T5.5, T0.7c.
- **Acceptance.**
  1. The report states each metric's definition in words. Autonomy rate at MVP: share of agent-assigned items merged with no commits authored by a person (identified by G1 agent identities), counting only items whose acceptance criteria were present when the run started (stand-in for the readiness check).
  2. Given a seeded dataset with known values, when the report runs, then every metric matches the expected value.
- **Research.** None needed.
- **Main risk.** The stand-in readiness rule differs from the PRD's A5. State that next to the number.

#### T6.6 · Security review of the MVP · enabler · M

- **Outcome.** The threat model extended to the full MVP (gateway, OAuth, Slack, install), an internal security review against it, and fixes or accepted-risk records for every finding rated high or critical.
- **Scope.** In: the review, fixes for high and critical findings, the record. Out: the third-party penetration test, which the PRD sets before GA (T7.13).
- **Requirements.** Enabler: the PRD's security requirement and its "security incident" risk.
- **Depends on.** T0.6, T4.12, T4.14, T5.10, T6.1b.
- **Acceptance.** No open high or critical finding without a fix or an accepted-risk record signed by the owner named in D-4.
- **Research.** None needed.
- **Main risk.** Findings that require redesign (for example of D3 enforcement). Run the review as early in the phase as the features allow.

#### T6.7 · Documentation for operators and pipeline authors · enabler · M

- **Outcome.** Published docs: install and upgrade, runner setup, pipeline file reference, agent roles, skills, tool permissions and the enforcement matrix, gates and evidence, GitHub and Slack setup, the API and CLI reference, and the telemetry field list.
- **Scope.** In: those pages, tested by following them on a fresh install. Out: marketing pages.
- **Requirements.** Enabler: the install target and design-partner onboarding depend on it.
- **Depends on.** T6.1b, T4.6a, T5.3.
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

#### T6.9a · Design-partner onboarding · enabler · M

- **Outcome.** Each of the first five design partners installed in a session where a person from the partner does the install and the project only observes, timed, run through the T0.7c baseline script, and trained on the default pipeline to a first gated pull request.
- **Scope.** In: one install session and one training session per partner, the timing record, the baseline. Out: weekly operations (T6.9b), features partners request (triaged into PH7 to PH9).
- **Requirements.** Enabler: the PRD's release 1 exit criterion and its time-to-first-run metric.
- **Depends on.** T6.1a, T6.1b, T6.2 to T6.8, T6.10, T0.7a, T0.7b, T0.7c.
- **Acceptance.** For each partner: the human install time from first command to first run's first event recorded, the baseline report stored, and the first gated pull request linked.
- **Research.** None needed.
- **Main risk.** Partners' own infrastructure delays the sessions. Schedule them in parallel, not in sequence.

#### T6.9b · Alpha operations, first four weeks · enabler · M

- **Outcome.** A weekly review with each partner using its metrics report, an issue channel with a response target, and a weekly alpha summary against the PH6 exit criteria and the kill criteria in section 4. Operations after the fourth week continue at about one engineer-day per week, outside this plan's size sums.
- **Scope.** In: weekly reviews, triage of partner issues into tasks, the weekly summary. Out: fixing what partners find (goes into the affected tasks).
- **Requirements.** Enabler: the PRD's release 1 exit criterion.
- **Depends on.** T6.9a.
- **Acceptance.** For each of the four weeks: one metrics report per partner received or its absence recorded, and a weekly summary published that states each exit and kill criterion's current value.
- **Research.** None needed.
- **Main risk.** Partners stop after week one. Track weekly use against the kill criteria in section 4.

#### T6.10 · Data retention controls for runs and logs · M

- **Outcome.** Admins set retention periods for run records, run event logs, transcripts, tool-call logs (from T8.8 when it lands), evidence attachments and exported telemetry. A scheduled job deletes expired data and records each deletion. The audit log keeps its hash chain intact across deletion: expired audit records are replaced by a signed checkpoint holding the hash of the deleted range, so `verify` still passes.
- **Scope.** In: retention settings per data type, the deletion job, checkpoints for the audit chain, a dry-run report of what would be deleted. Out: legal hold workflows, per-item retention overrides.
- **Requirements.** The PRD's compliance requirement ("Data retention controls"), which Draft v0.1 deferred with no task.
- **Depends on.** T4.5, T3.3, T6.3.
- **Acceptance.**
  1. Given a 30-day retention on transcripts, when the job runs, then transcripts older than 30 days are gone from storage and backups taken afterwards, and each deletion is recorded with the data type, range and time.
  2. Given audit records older than the audit retention are deleted, when the verify command runs on the remaining log, then it passes, and it still reports the first altered record when one is altered.
  3. Given the dry-run report, then it lists the counts per data type that the next run of the job would delete.
- **Research.** None needed.
- **Main risk.** Retention conflicts with G4's "immutable" audit log. The checkpoint keeps tamper evidence; whether audit records may be deleted at all is listed as a PRD question in proposed change 17.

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

**Exit criteria.**

1. Every acceptance criterion of R8.1, R8.2, T8.1 to T8.5, T8.6a, T8.6b and T8.7 to T8.10 passes.
2. The T3.11 load harness, re-run on the current release, meets the v1 scale target the owner set from T3.11's measurement (proposed change 13), or the shortfall is published with the release notes.

#### R8.1 · Next runtimes: Cursor, Copilot or a generic adapter · research · S (2 days)

- **Question.** For Cursor's and GitHub Copilot's command-line agents (and any open-source runtime D-10 names), how can each be driven non-interactively, what event stream does it expose, and what can be enforced for its tool calls?
- **Outcome.** A report in the same form as R0.1 and R0.2, and a recommendation for D-10.
- **Acceptance.** For each runtime: a headless run log, the list of enforceable tool paths, and the version tested.
- **Depends on.** None.
- **Research status.** Assumed → this task. Neither runtime was checked for this document.
- **Main risk.** A runtime with no headless mode or no tool-call control cannot meet D3.

#### T8.1 · Local machine runner · M

- **Outcome.** The runner from T1.5 hardened for developer machines: installs with the CLI, runs with the same isolation where the OS allows, and has a stated recovery promise. The promise: a run recovers from its last acknowledged checkpoint, which is the last point where the runner pushed the run's branch, uploaded its transcript and the control plane acknowledged both. Work after that checkpoint that was not published (uncommitted or unpushed changes, and turns not yet uploaded) is lost if the laptop is lost or does not return, and the card says so. When a laptop runner stops sending heartbeats (sleep, network loss, shutdown), the run is marked "runner offline"; after a configurable grace period it resumes on another runner from the last acknowledged checkpoint, if the agent role allows that, or waits.
- **Scope.** In: macOS and Linux, install through the CLI, isolation using each runtime's own sandbox [S3, S7], checkpoints at turn boundaries, the offline rule, the card message naming the checkpoint commit. Out: Windows native, recovering unpublished work from a lost machine, OS-specific sleep detection (heartbeat loss is the signal).
- **Requirements.** B3 (local machine, P1).
- **Depends on.** T3.1, T1.17, T3.3, T3.7.
- **Acceptance.**
  1. Given a laptop runner that stops heartbeating mid-run, when the grace period passes and another runner with matching labels exists, then the run resumes there from the last acknowledged checkpoint, and the card names the checkpoint commit and says that later unpublished work was lost.
  2. Given the laptop returns before the grace period ends, then the run continues on it with no duplicate turns recorded.
  3. Given a run with uncommitted changes since its last checkpoint, when the laptop is removed for good, then the card lists the last checkpoint commit and marks the run "recovered from checkpoint, unpublished changes lost".
- **Research.** Verified [S3, S7] for sandbox platforms. Resume on another machine assumed → R0.9.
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

#### T8.6a · Skill and workflow changes: change request and approval · M

- **Outcome.** A change to a skill binding, agent role or pipeline opens a change request with a diff and applies only after an approver accepts it. In-flight runs finish on the policy revision and skill versions they started with (the policy revision introduced in T4.6a and bound into gate decisions in T5.1).
- **Scope.** In: change requests from the UI and from pushes to `mydevtodos.yaml`, the diff, approval, version pinning of in-flight runs. Out: dry runs (T8.6b), automatic promotion.
- **Requirements.** C4 (review and diff), and the PRD's "workflow change" flow.
- **Depends on.** T4.6a, T4.8, T5.1.
- **Acceptance.**
  1. Given an edited skill binding, then the change request shows the diff, and no run uses the new version until an approver accepts it.
  2. Given a run in progress when a change is accepted, then that run's later turns and its gate decisions use the revision it started with, and the run record names it.
- **Research.** None needed.
- **Main risk.** Changes pushed to the file outside the UI. Treat a push as opening a change request, never as applying it.

#### T8.6b · Skill and workflow changes: dry-run replay · M

- **Outcome.** A change request can be dry-run against a chosen set of past items in sandboxed runs, with the results shown next to the old version's.
- **Scope.** In: choosing past items (including T1.12 corpus entries), running them under the old and new versions, side-by-side comparison of verdicts, evidence and cost, a cap on the dry-run set. Out: automatic promotion.
- **Requirements.** C4 (dry run).
- **Depends on.** T8.6a, T5.11.
- **Acceptance.** Given an edited skill, then the change request shows the dry-run outcome under both versions on at least 5 past items, with cost per item, and the dry runs leave no branch, pull request or evidence on live items.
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
- **Scope.** In: storage, redaction rules (defaults plus admin rules), search, retention through the T6.10 job. Out: exporting to external log systems.
- **Requirements.** D5.
- **Depends on.** T4.11, T4.5, T6.10.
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
- **Depends on.** R8.2, T8.8.
- **Acceptance.** Given a finished run, when exported, then an OpenTelemetry collector accepts the trace and shows one span per tool call, with the attribute names R8.2 chose.
- **Research.** Assumed → R8.2.
- **Main risk.** Secrets in traces. Apply T8.8's redaction first.

#### R8.2 · OpenTelemetry semantic conventions for agent runs · research · S (0.5 days)

- **Question.** How do a run's turns, tool calls, token counts and costs map to the current OpenTelemetry semantic conventions for generative AI, and which attributes have no convention?
- **Outcome.** A mapping table from the common run event schema (T1.6) to span names and attributes, the convention version pinned, and a sample trace exported to a collector.
- **Acceptance.** The sample trace is accepted by a stock OpenTelemetry collector, and every attribute in it is either from the pinned convention or listed as a project-specific extension.
- **Depends on.** None.
- **Research status.** Assumed → this task. No OpenTelemetry page was opened for this document.
- **Main risk.** The conventions may still be marked experimental. Pin the version and treat changes as an adapter-style contract update.

---

### PH9 · v1 tracker breadth, integrations and insight (GA)

**PRD release phase:** 2. v1, general availability.

**Goal.** Teams can migrate from their tracker, connect more code hosts and tools, and see cost and quality; full member permissions.

**Entry conditions.** PH8 exit criteria met.

**Exit criteria.**

1. Every acceptance criterion of R9.1a to R9.1d, T9.1 to T9.12, T9.13a to T9.13d and T9.14 to T9.17 passes.
2. The PRD's release 2 exit: rework rate under 5%, three teams migrated fully from another tracker, weekly active teams at or above the target set after the beta baseline.

#### R9.1a · Tracker APIs for importers and sync · research · M (3 days)

- **Question.** For Linear, Jira, Trello and GitHub Issues: which API, auth model and change feed does each offer for two-way sync, what are the rate limits, and in which format does each store rich text, workflow states and checklists?
- **Outcome.** One page per system, used by T9.3 to T9.7, including a sample of each system's rich-text format and workflow-state model for the T9.5 to T9.7 fixtures.
- **Acceptance.** Each page cites the system's current documentation with the date read, and includes one recorded API response per object type the importer maps.
- **Depends on.** None.
- **Research status.** Assumed → this task. None of these was checked for this document.
- **Main risk.** Some systems offer no change feed, which makes two-way sync polling-heavy.

#### R9.1b · Code host and CI APIs · research · S (2 days)

- **Question.** For GitLab (GitLab.com and self-managed), Bitbucket, and the CI or deploy system partners name first: how does each identify an app or bot, publish a gate result that blocks a merge, and report pipeline results, and what are the rate limits?
- **Outcome.** One page per system, used by T9.8, T9.9 and T9.10.
- **Acceptance.** Each page cites the system's current documentation with the date read, and names the mechanism that would block a merge on a failed gate.
- **Depends on.** None.
- **Research status.** Assumed → this task.
- **Main risk.** No GitHub App equivalent on one host. Then agent identity (G1) there uses a bot account, recorded as a weaker control.

#### R9.1c · Observability and incident APIs · research · S (2 days)

- **Question.** For Sentry, Datadog and PagerDuty: how does each deliver new alerts or incidents (webhook, polling), with which payload and deduplication key, and under which auth model?
- **Outcome.** One page per system, used by T9.11 and T9.12.
- **Acceptance.** Each page cites the system's current documentation with the date read, with one recorded sample payload.
- **Depends on.** None.
- **Research status.** Assumed → this task.
- **Main risk.** Webhook-only delivery to a self-hosted install behind a firewall. Record the polling fallback for each.

#### R9.1d · Design and docs sources: MCP servers and APIs · research · S (2 days)

- **Question.** For Figma, Notion, Confluence and Google Drive: does a maintained MCP server exist that the gateway can front, which read scopes does it need, and how is access revoked?
- **Outcome.** One page per system, used by T9.13a to T9.13d, naming the server or API, the narrowest read scope, and the revocation steps.
- **Acceptance.** Each page cites the system's current documentation with the date read.
- **Depends on.** None.
- **Research status.** Assumed → this task.
- **Main risk.** A source with no MCP server. Then its task builds a small read-only server, and its size is re-checked.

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
- **Requirements.** A8 (part). **Depends on.** R9.1a, T2.1. **Scope.** In: the engine. Out: per-tracker connectors (T9.4 to T9.7).
- **Acceptance.** Given a scripted fake tracker, the engine passes a test suite covering create, edit and delete in both directions and one conflict per field type.
- **Research.** Assumed → R9.1a. **Main risk.** A sync engine is a product of its own (the PRD's "two products" risk).

#### T9.4 · GitHub Issues importer and sync · M

- **Requirements.** A8 (part). **Depends on.** T9.3. **Outcome.** Import and two-way sync with GitHub Issues. **Scope.** In: issues, labels, assignees, comments. Out: Projects (GitHub's).
- **Acceptance.** Given a repository with 500 issues, then all import with labels and assignees mapped, and an edit on either side appears on the other within the sync interval.
- **Research.** Assumed → R9.1a. **Main risk.** Rate limits.

#### T9.5 · Linear importer and sync · M

- **Outcome.** Import and two-way sync with Linear: issues, states, labels, assignees, sub-issues and comments. **Requirements.** A8 (part). **Depends on.** T9.3. **Scope.** In: those objects, a state-mapping file per Linear team. Out: Linear projects and cycles (mapped later to T9.1 if partners ask).
- **Acceptance.** Fixtures recorded from a test workspace, run in CI: (1) an issue whose description uses Linear's rich-text features round-trips to myDevToDos and back with no visible change; (2) a team with custom workflow states maps through the mapping file, and an unmapped state is reported, not guessed; (3) an incremental update (one field changed on one issue among 500) syncs that change only, within the sync interval.
- **Research.** Assumed → R9.1a for the rich-text format, the workflow-state model and the change feed. **Main risk.** Rate limits on the initial import.

#### T9.6 · Jira importer and sync · M

- **Outcome.** Import and two-way sync with Jira: issues, statuses, labels, assignees, sub-tasks and comments. **Requirements.** A8 (part). **Depends on.** T9.3. **Scope.** In: those objects, a mapping file for custom fields and statuses per Jira site, rich-text conversion. Out: Jira dashboards and boards.
- **Acceptance.** Fixtures recorded from a test site, run in CI: (1) a description in Jira's rich-text format (Atlassian Document Format, per R9.1a) with a table, a code block and a mention round-trips with no visible change, or each lossy element is listed in a conversion report; (2) a custom workflow with statuses outside To Do, In Progress and Done maps through the mapping file, and an unmapped status is reported; (3) an incremental update syncs one changed issue among 500 within the sync interval.
- **Research.** Assumed → R9.1a for the rich-text format, workflows and the change feed. **Main risk.** Custom fields and workflows vary per site; the mapping file is required, not optional.

#### T9.7 · Trello importer and sync · M

- **Outcome.** Import and two-way sync with Trello: cards, lists as stages, labels, members, checklists as acceptance criteria, and comments. **Requirements.** A8 (part). **Depends on.** T9.3. **Scope.** In: those objects, a list-to-stage mapping file. Out: Trello power-ups.
- **Acceptance.** Fixtures recorded from a test board, run in CI: (1) a card description with formatting round-trips with no visible change; (2) a checklist imports as acceptance criteria with stable IDs, and reordering it in Trello keeps the IDs; (3) moving a card to an unmapped list is reported, not guessed; (4) an incremental update syncs one changed card among 500 within the sync interval.
- **Research.** Assumed → R9.1a for the description format, checklists and the change feed. **Main risk.** Boards used as personal to-do lists rather than pipelines. The mapping file makes that explicit.

#### T9.8 · CI and deploy evidence beyond GitHub Actions · M

- **Outcome.** Evidence from at least two more CI or deploy systems, chosen from partner demand, through a generic commit-status reader plus one native integration.
- **Requirements.** E3 (P1). **Depends on.** T5.6, R9.1b. **Scope.** In: generic commit statuses [S15] and one native system. Out: others.
- **Acceptance.** Given a commit status from an external CI with context `ci/x`, then it appears as evidence with its state, its raw value, its creator and link, and a gate counts it only if that creator is the check's expected producer (T5.1).
- **Research.** Verified [S15] for commit statuses; the native system assumed → R9.1b. **Main risk.** Commit statuses can be created by any user with push access [S15], so producer binding matters more here than for check runs.

#### T9.9 · GitLab integration · M

- **Outcome.** GitLab repositories, merge requests, pipelines and approvals with the same features as E1, including gate publishing.
- **Requirements.** E4 (part). **Depends on.** R9.1b, T5.5. **Scope.** In: GitLab.com and self-managed. Out: Bitbucket.
- **Acceptance.** The PH3 cross-runtime item test passes on a GitLab repository, ending with a merge request blocked by the gate until it passes.
- **Research.** Assumed → R9.1b. **Main risk.** Agent identity model differs from GitHub Apps.

#### T9.10 · Bitbucket integration · M

- As T9.9, for Bitbucket. **Requirements.** E4 (part). **Depends on.** R9.1b, T5.5. **Research.** Assumed → R9.1b.

#### T9.11 · Sentry integration and alert triggers · M

- **Outcome.** Sentry issues create work items with stack trace and release context, and pipelines can trigger runs on new alerts.
- **Requirements.** E5 (part), B11 (alerts). **Depends on.** R9.1c, T7.9.
- **Scope.** In: Sentry, the alert trigger type. Out: Datadog and PagerDuty (T9.12).
- **Acceptance.** Given a new Sentry issue matching a rule, then an item exists with the stack trace and a run starts if the pipeline says so.
- **Research.** Assumed → R9.1c. **Main risk.** Alert storms. Deduplicate by fingerprint.

#### T9.12 · Datadog and PagerDuty integrations · M

- As T9.11, for Datadog monitors and PagerDuty incidents. **Requirements.** E5 (part). **Depends on.** R9.1c, T9.11. **Research.** Assumed → R9.1c.

#### T9.13 · Design and docs as context sources (split by connector)

T9.13 is split into one task per connector, T9.13a to T9.13d. Each follows the same pattern: a catalog entry (T8.7) for the source's MCP server or a small read-only server where R9.1d finds none, the narrowest read scope, and two tests against the real provider. Text returned from a document is wrapped as untrusted content, but delimiters are not an authorization control; authorization is the scoped grant and the provider's own access check.

#### T9.13a · Notion as a context source · M

- **Outcome.** A run whose stage grants the Notion read tool can read a Notion page linked from the item, through the gateway, as text capped at a configured size. **Requirements.** E6 (part). **Depends on.** R9.1d, T8.7. **Scope.** In: read-only access to pages the connection's scope covers, audit of fetched page IDs. Out: writing back (A9, P2), other sources.
- **Acceptance.** (1) Scoped read: given a connection scoped to one page tree and an item linking a page inside it and one outside it, then the run reads the first and gets a permission error for the second, and the audit log records both page IDs. (2) Revoked access: given the admin revokes the connection at Notion, when the run calls the tool again, then it fails with an authorization error and no cached content is returned. (3) Given a stage without the grant, then the gateway denies the call and makes no upstream request.
- **Research.** Assumed → R9.1d. **Main risk.** Prompt injection in page text. The grant limits what a run can reach; the untrusted-content wrapper limits nothing on its own.

#### T9.13b · Confluence as a context source · M

- **Outcome, scope, acceptance and risk.** As T9.13a, for Confluence pages within a space the connection's scope covers. **Requirements.** E6 (part). **Depends on.** R9.1d, T8.7. **Research.** Assumed → R9.1d. Both tests (scoped read, revoked access) run against a real Confluence site.

#### T9.13c · Figma as a context source · M

- **Outcome, scope, acceptance and risk.** As T9.13a, for Figma files: the run reads a file's frame names, text layers and comments, not images. **Requirements.** E6 (part). **Depends on.** R9.1d, T8.7. **Research.** Assumed → R9.1d. Both tests run against a real Figma team.

#### T9.13d · Google Drive as a context source · M

- **Outcome, scope, acceptance and risk.** As T9.13a, for Google Docs, Sheets exported as text, and plain files in a shared folder the connection's scope covers. **Requirements.** E6 (part). **Depends on.** R9.1d, T8.7. **Research.** Assumed → R9.1d. Both tests run against a real Google Workspace domain.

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

### Alternative track: eight-week gate experiment

**Status.** Adopted on Dec 8, 2026, when the owner chose option B of decision D-13 (see `docs/decisions/0004-gate-experiment-first.md`). It is now part of PH1, and its PH1 exit criterion 2 applies. It departs from the PRD's release order in Draft v0.2 and earlier, The week plan and the prototype definitions come from review 2, section 4 (`docs/plan-discussion.md`); the task format below is this document's.

**Purpose.** Test the product's main bet, differentiation hypothesis 2 (stages that require evidence, verified independently, make agents trustworthy), on this repository within eight weeks, before building the PH2 tracker breadth.

**Budget.** About 80 engineer-days for two engineers over eight calendar weeks (review 2's judgment, not a measurement). A third engineer can bring the Codex adapter forward and widen the replay. The estimate holds for one repository, one fixed pipeline, and GitHub's own review screen.

**What it replaces in PH1 and PH2.** PH1 keeps T1.1 to T1.14, T1.17 and R1.1, narrowed where the week plan says so, and adds T1.15 and T1.16. PH1's exit criterion 2 becomes: every working day of two consecutive public weeks, at least one item passed through Build, a Verify gate (T1.15) with an independent verdict (T1.16), and Review, and the dogfood report (T1.13) adds catch, false-rejection, time-to-decision and cost figures from T5.11's method run on the live items. PH2 does not start until the owner reviews the experiment's result.

**What waits until after the experiment.** T2.1, T2.2, T2.3 and T2.12 (tracker breadth and GraphQL); generalized policy and MCP work (T4.6a, T4.6b, T4.9, T4.10, T4.11, T4.12, T4.14); Slack (R5.1, T5.9, T5.10); configurable retries (T7.3); takeover (T3.8); the install onboarding (T6.1b); the PH9 connectors. Keyboard access (part of T2.4) still applies to every screen the experiment ships.

**Week plan.**

| Weeks | Deliverable |
| --- | --- |
| 1 | Close D-1 to D-4 for the experiment, land T0.2's licence, run a reduced T0.5 including the do-it-yourself baseline, settle the issue mapping (R0.10). Start T0.6 and partner recruiting (T0.7a). |
| 2 to 3 | One engineer: the narrow T0.3 and T0.4 service and CI, issue intake and dispatch (T1.14). The other: T1.5 to T1.8 on one disposable Linux runner, with T1.17 isolation, credential separation and cancellation (T1.10). Begin T1.12 corpus selection. |
| 4 to 5 | T1.15 and T1.16: current-head CI evidence, an independent read-only reviewer, a required GitHub check, a minimal evidence view. Run the first paired defective and clean cases privately. Demonstrate a failed transition and invalidation after a new push. |
| 6 | Repeat the gate cases with a narrow T3.4 Codex adapter if capacity permits. Complete T1.11 and D-11 before public operation. A one-runtime result answers only the Claude Code hypothesis. |
| 7 to 8 | T1.13 for two consecutive public weeks, and the T5.11 method against the do-it-yourself baseline. Record every attempted item, including blocks, false rejections, time to human decision and cost. Ask maintainers whether they delegated work they previously kept. |

#### T1.15 · Verify transition with a fixed gate · M

- **Outcome.** A fixed Verify stage between Build and Review: an item leaves Verify only when CI's required checks concluded `success` from their expected producers on the current head commit and an independent verdict from T1.16 for that commit says "pass". Evidence links appear on the card, and the gate result is published as the required GitHub check `mydevtodos/gates`. This is a prototype slice of T5.1, T5.2, T5.3, T5.4 and T5.6; those tasks rebuild it in full in PH5.
- **Scope.** In: one fixed gate (CI plus verdict), producer, head-commit, criteria-revision and policy-revision binding as R1.1 specifies, the evidence links, publishing the check, invalidation on a new push, every move path (board, label, API) routed through the same decision. Out: configurable gates, evidence types beyond CI results and the verdict, overrides (the prototype has none), Slack.
- **Requirements.** F1, F2, F3 (slices). Prototype for the alternative track only.
- **Depends on.** T1.8, T1.16, R0.8, R1.1.
- **Acceptance.**
  1. Given an item in Verify with no CI result or no verdict, when anyone tries to move it to Review by any path, then the move is refused and the card names the missing evidence.
  2. Given `success` from the expected producers and a "pass" verdict, all for the current head, then the move to Review is allowed and `mydevtodos/gates` shows success on that commit.
  3. Given the gate passed on commit A, when commit B is pushed and a late passing result for A arrives, then the item stays in Verify and `mydevtodos/gates` on B is pending.
  4. Given a check with the required name and conclusion `success` from another producer, or a `skipped` or `neutral` conclusion, then the gate does not count it.
- **Research.** Verified [S13, S14, S20]. Producer identification from R1.1.
- **Main risk.** Accepting a same-named check from another producer. Acceptance 4 tests it.

#### T1.16 · Independent verdict on the candidate · M

- **Outcome.** When an item enters Verify, a fixed handoff gives a separate reviewer session the item's acceptance criteria and the candidate head commit, and nothing from the implementer's session. The reviewer runs under its own agent identity with read-only access to the worktree and returns a verdict (pass or fail, with the criteria it judged and the defects it found) that only it can submit, bound to that commit. This is a prototype slice of T7.2 and T7.4.
- **Scope.** In: the handoff, a read-only reviewer launch profile on T1.6's adapter in a T1.17 container, a separate reviewer identity and credential, the verdict format, submission bound to the commit. Out: model or runtime independence rules (T7.4), structured handoff notes beyond criteria and commit (T7.2), retries (T7.3).
- **Requirements.** B8, F4 (slices; both P1 in the PRD). Prototype for the alternative track only.
- **Depends on.** T1.6, T1.7, T1.17.
- **Acceptance.**
  1. Given a verdict submitted with the implementer's credential, or for a commit other than the candidate, then it is refused.
  2. Given the reviewer session, when it tries to write to the worktree or push, then the write fails.
  3. Given the T1.12 corpus run through T1.16 as in T5.11, then the result reports how often the reviewer and the implementer accepted the same defect (correlated errors), per defect type.
- **Research.** None needed beyond R0.1 for the read-only launch profile.
- **Main risk.** Reviewer and implementer on the same model make the same mistakes. Acceptance 3 measures it rather than assuming independence.

---

## 4. Cross-cutting

### Definition of done for every task

A task is done when all of these hold:

1. Every acceptance criterion passes, shown by an automated test or, where a test is impractical, a recorded demonstration linked from the pull request.
2. The code is reviewed and approved by someone other than the author.
3. CI is green: lint, unit and integration tests, licence check, vulnerability scan and secret scan (T0.4).
4. Self-dogfooding, as a bootstrap. Before the PH1 prototype is usable, this point does not apply. From the start of T1.13 on, the work went through myDevToDos itself and the pull request links its run. From T5.2 on (PH5), the pull request also carries its evidence from the evidence model. Until then, the run link and CI results stand in for it.
5. From PH2 on, any new human action is also available through the API, the CLI and, from PH4 on, the MCP server, as the PRD's agent persona requires.
6. From PH4 on, every new agent action or policy decision writes an audit record (T4.5).
7. Secrets, tokens and model keys do not appear in logs, traces, API responses or transcripts. Authorization is checked on the server for every new route.
8. User-facing changes meet WCAG 2.1 AA and are keyboard-operable; the performance harness (from T2.11) does not regress.
9. Docs that the change affects are updated in the same pull request.
10. Any claim about a third-party system that the task relied on is cited or listed as an assumption in the pull request.

### Critical path

The longest dependent chain to the MVP exit runs:

T0.1 → T0.3 → T1.2 → T1.4 → T1.5 → T1.7 → T1.17 → T1.11 → T1.14 → T1.13 → PH2 (T2.1 → T2.5 → T2.7 → T2.10) → T3.1 → T3.2b → T3.4 → T3.7 → T3.9 → T4.6a → T4.11 → T4.6b → T4.13 → T5.1 → T5.3 → T5.7 → T6.1a → T6.1b → T6.6 → T6.9a → T6.9b → the PRD's release 1 exit.

Three things sit beside it and can stall the end of it regardless of engineering speed:

- **Design-partner recruiting** (T0.7a, ongoing). Five teams at the D-14 run count is the MVP exit criterion. Start on day one.
- **Research reports** R0.1, R0.2, R0.3 and R0.11. If they show D3 cannot be enforced as the PRD states, T4.6a, T4.6b and T4.13 change, and so does the PRD.
- **Owner decisions** D-3 and D-13. Both change the shape of PH1 and PH2; the defaults in the next table keep work moving if they stay open.

### Disputed decisions for the owner

**Update, Dec 8, 2026.** Items 1 (D-3) and 2 (D-13) are decided: option B for both. See `docs/decisions/0003-attach-to-github-issues-first.md` and `docs/decisions/0004-gate-experiment-first.md`. The PRD is at Draft v0.3 with both applied. The task definitions that depend on them are rewritten in the next revision of this document. Until then, each decision record lists the tasks it changes.

The three reviewers (this author, review 1 and review 2) disagree on these four, and the owner decides. This document does not decide them. Each default is the PRD's position and applies if the owner stays silent. Costs are in engineer-weeks, using this document's sizing (S 0.2 to 0.4, M 0.6 to 1.0), and are judgments.

**1. D-3 · Standalone tracker, or attach to GitHub Issues first.** All three reviewers lean towards attaching first. The PRD's P0 (A1 to A4) implies a standalone tracker in the MVP. R0.10 supplies the evidence before the record closes.

| Option | Task changes | Cost |
| --- | --- | --- |
| A. Standalone (default) | As planned: T1.2 to T1.4, T2.1 to T2.6 and T2.11's 5,000-item benchmark stay; T9.3 and T9.4 remain migration work. | No change to the sums. Buys independent editing, offline behavior and a portable tracker, at the cost of a second work-item system built before demand is tested. |
| B. Attach-first | GitHub authoritative for issue identity, title, body and pull request lifecycle; myDevToDos for criterion IDs, runs, stage policy, evidence and approvals. Rewrite T1.2 as an issue projection plus local run ledger, T1.3 as an accessible run queue, T2.5 and T2.6 around GitHub identities and locally held criteria. Bring the issue-reading and reconciliation parts of T9.4 and T5.4 forward into PH2. Specify field ownership in T5.5. Defer T2.1, T2.2 and T2.3 out of the MVP. Keep T2.4's keyboard access for every screen shipped. Needs a PRD requirement for a GitHub-authoritative work item (proposed change 16). | Removes T2.1, T2.2, T2.3 from the MVP path (1.8 to 3.0) and adds about one M for the issue projection and reconciliation plus one S for field ownership (0.8 to 1.4). Net saving about 0.4 to 2.2. The rewrites of T1.2, T1.3, T2.5 and T2.6 keep their sizes. |

**2. D-13 · Order: the PRD's release order, or the eight-week gate experiment.** The plan follows the PRD: gates in PH5, an independent reviewer in PH7. Reviews 1 and 2 want the gates and a minimal independent reviewer tested early.

| Option | Task changes | Cost |
| --- | --- | --- |
| A. PRD order (default) | As planned. Gates (T5.1 to T5.3) after about 35 to 60 engineer-weeks of earlier work (PH0 to PH4); T5.11's first gate-quality number in PH5; independent reviewer (T7.4) in PH7. | No change to the sums. |
| B. Eight-week experiment | Adds T1.15 and T1.16 to PH1 (alternative track, end of section 3), with T1.14, T1.17 and R1.1 already in the main plan. Defers T2.1 to T2.3, T2.12, T4.6a, T4.6b, T4.9 to T4.12, T4.14, R5.1, T5.9, T5.10, T3.8, T6.1b and T7.3 until the owner reviews the result. | Adds 1.2 to 2.0 (T1.15 and T1.16). Part of that, up to the same amount, may be rebuilt when T5.1 to T5.6 and T7.2 and T7.4 arrive. Review 2 budgets the whole experiment at about 80 engineer-days (16 engineer-weeks) for two engineers over eight calendar weeks. No deferred task is removed. |

**3. D-11 · The runner profile for public dogfooding.** Applies whichever option of D-13 is chosen.

| Option | Task changes | Cost |
| --- | --- | --- |
| A. Container plus runtime controls (default) | Public dogfood starts when T0.6 is approved and T1.17 and all six T1.11 tests pass on the dogfood runner. Shell egress is limited by the runtime sandbox or R0.11's configuration; web tools are disabled or limited by permission rules; no repository MCP servers; any path R0.11 marks unconfined is recorded in the D-11 record. This matches the PRD's security requirement ("sandboxed runs, default-deny network egress") with what PH1 builds. | No change to the sums (T1.17 is already counted in PH1). |
| B. Also the egress proxy before public use | As A, plus T3.2b moved into PH1 ahead of T1.13. T3.2b then depends on T1.17 and R0.3 only, and T3.1 builds on it. | Moves 0.6 to 1.0 from PH3 to PH1; total unchanged. Delays PH1's exit by about one week. |
| C. Private dogfood until T3.2b | Dogfood on a private mirror until T3.2b lands, then in public. Changes the PRD's release 0 exit criterion ("in public"), so it needs a PRD change. | No change to the sums. Delays the public part of the release 0 exit until PH3. |

**4. D-14 · PH6 exit thresholds, set before partner data is collected.**

| Option | Thresholds | Cost |
| --- | --- | --- |
| A. PRD (default) | 5 design-partner teams, 50 or more agent runs a week each, autonomy rate above 30%. No catch-rate or false-rejection threshold. | No change. |
| B. Reviewed thresholds | Owner sets, before data: runs per team per week (reviews suggest about 20); share of defective items caught on the T1.12 replay (review 1 suggests at least 60%); tolerable false rejections on clean controls and on live items. The numbers in brackets are reviewers' judgments, not measurements. | T5.11 already produces the replay figures. Live false rejections need one more metric in T6.5 (within its M; about one S of extra work, 0.2 to 0.4). |

### Decisions needed before tasks can start

| ID | Decision | Default proposed | Blocks |
| --- | --- | --- | --- |
| D-1 | Will there ever be a hosted or paid tier? | Decided Dec 8, 2026 (decision 0001): none planned; revisit at v1 GA | D-2, T0.2 |
| D-2 | Licence and contributor agreement | Decided Dec 8, 2026 (decision 0002): Apache-2.0 with a DCO | T0.2 and every code commit |
| D-3 | Standalone tracker first, or agent layer on an existing tracker first | Disputed; see "Disputed decisions", item 1. Decided Dec 8, 2026 (decision 0003): option B, attach-first. R0.10 tries to disprove it in week 1 | T1.2, T1.3, T1.14, PH2 (T2.1 to T2.6 change shape) |
| D-4 | Team size, target date, owner of security sign-off, budget for an external penetration test | Open | Calendar, T6.6, T7.13 |
| D-5 | Stack: language, database, event store, durable workflow engine | Decided Dec 8, 2026 (decision 0005): TypeScript on Node LTS, SQLite, an event ledger with a hand-rolled state machine (R0.6 option 3). R0.6 measures it | T0.3 |
| D-6 | Telemetry and data sharing: off, opt-in anonymous counts, or partner agreements only | Opt-in anonymous counts plus partner data agreements | T0.7b, T6.4, T6.5 |
| D-7 | API keys only, or also seat-subscription logins on runners | From R0.7; expected API keys only at MVP | T4.3, T4.4 |
| D-8 | Human login method | GitHub OAuth, then OIDC | T1.1 |
| D-9 | Gate enforcement on GitHub: check run through the GitHub App, or commit status | From R0.8; expected a check run named `mydevtodos/gates` | T5.3 |
| D-10 | Runtimes after Claude Code and Codex | From R8.1 | T8.3, T8.4 |
| D-11 | Go or no-go for public dogfooding, and the runner profile it uses | Disputed; see "Disputed decisions", item 3. Default: go once T0.6 is approved and T1.17 and T1.11 pass on the dogfood runner | T1.13 |
| D-12 | Name and positioning check: package registries, domain, trademark, and whether "myDevToDos" reads as a personal to-do app | Open | Package publishing (T6.8, T9.14) |
| D-13 | Order: the PRD's release order, or the eight-week gate experiment | Disputed; see "Disputed decisions", item 2. Decided Dec 8, 2026 (decision 0004): option B, the eight-week gate experiment | PH1 exit criterion 2, PH2 start, T1.15, T1.16 |
| D-14 | PH6 exit thresholds: runs per team per week, share of defective items caught, tolerable false rejections | Disputed; see "Disputed decisions", item 4. Default: the PRD's numbers. Must be recorded before partner data is collected | PH6 entry and exit, T6.5 |

### Risks

| Risk | Evidence | Mitigation in this plan |
| --- | --- | --- |
| Multi-runtime orchestration on the team's own compute is not a differentiator | The facilitator's check in `docs/plan-validation.md` found three open-source projects (Vibe Kanban, It's a Plan, Multica) that already assign issues to Claude Code, Codex and other runtimes on the team's own machines, with worktrees, live diffs or review gates. Not opened by this author | T0.5 verifies them first-hand and answers which differentiator is left. If only evidence gates remain, see proposed change 4 |
| The do-it-yourself baseline is good enough | Vendors' GitHub Actions integrations plus required status checks [S14] cost nothing | T0.5 tests it as a product. T5.3 builds on required checks rather than competing with them. Kill criterion below |
| Sustainability of a free, open-source product with monthly runtime churn | Vibe Kanban's owner announced closure in April 2026 for lack of a business model (reported by the facilitator, not opened by this author); both runtimes document version-specific behavior [S1] | T3.5 nightly contract tests; freeze at two runtimes until PH8; D-1 and D-4 settle funding and capacity |
| Tool-call policy is not enforceable everywhere | Codex hooks can fail open, do not cover hosted tools, and do not support `ask` [S6]; a failed or timed-out Claude Code hook lets the action run unless `onFailure: "block"` is set [S2]; skill-injected commands bypass `PreToolUse` [S4]; Claude Code's sandbox covers shell commands only [S3]; runner-supplied hooks do not run in bare mode [S1] | R0.1 to R0.3 and R0.11; T1.17 container and T3.2b egress proxy as the hard boundary; T4.6b failure tests; T4.13 approvals only on paths that can withhold; proposed change 3 |
| Cost double-counted or caps ignored after resume | `total_cost_usd` after `--resume` is the conversation's whole total [S1]; `--max-budget-usd` ignores restored totals and can be overshot [S18] | T1.6 and T4.3 charge once per segment; T4.4 passes the remaining allowance minus headroom and reserves atomically; R0.7 measures the overshoot |
| A gate passes on stale or foreign evidence | Branch protection accepts `successful`, `skipped` and `neutral` [S20]; any user with push access can create a commit status [S15] | R1.1; T5.1 requires `success` from the expected producer bound to head, criteria and policy revisions; T5.2 marks superseded evidence stale; T5.6 keeps raw conclusions |
| Repository-controlled configuration runs inside agent runs | Without `--bare`, Claude Code runs the repository's hooks and MCP servers even in an untrusted folder [S1]; Codex project MCP servers can run outside the sandbox when trusted [S5] | T0.6, T1.6 acceptance 3, T1.11, T3.4 acceptance 2 |
| Prompt injection through public issues during dogfood | The PRD's release 0 exit requires public dogfooding | T0.6 before any public run; maintainer label rule; no secrets in Build; egress allowlist |
| Cost and hard stops fail under seat subscriptions | Bare mode never reads OAuth credentials [S1]; Codex reports tokens, not currency [S5]; OpenAI advises against ChatGPT-managed auth on public repositories [S5] | R0.7, D-7, T4.3 records "cost unknown" rather than zero |
| MCP protocol transition | Current version `2026-07-28` is stateless; `2025-11-25` and earlier use a handshake [S11] | R0.5; T4.9 and T4.11 support both generations |
| Self-hosted installs cannot receive GitHub webhooks behind firewalls | Webhook reachability assumed; polling is bounded by installation rate limits [S19], eased by free `304` responses to authenticated conditional requests [S21] | R0.8 measures polling latency and catch-up under load before any latency promise; T5.4 polls conditionally; T6.1b and T6.2 test an install with no inbound port |
| Fork pull requests | The Checks API does not detect pushes to fork branches [S13] | T5.3 proposes no fork support at MVP |
| The MVP is large for a small team | 48 to 82 engineer-weeks to the MVP exit by this plan's sizing (41 to 70 in Draft v0.1, before the reviews' additions) | Proposed changes 4 and 6 offer a smaller cut; D-3 option B saves about 0.4 to 2.2; D-4 sets capacity |
| Design partners not found, or below 50 runs a week | `docs/plan-validation.md` suggests about 20 runs a week is more realistic | T0.7a from day one; D-14; proposed change 8 |
| Gate value cannot be shown with live numbers | 5 teams and a few hundred runs give noisy rates | T1.12 and T5.11 replay benchmark |

### Kill and pivot checks

These come from `docs/plan.md` and `docs/plan-validation.md`; they are proposals, set before data arrives:

- After T0.5: if every differentiator except evidence gates is already provided by a surveyed product, re-scope to gates (proposed change 4) before PH2.
- After T5.11: if Verify catches fewer than half of seeded defects on both runtimes (a catch counts only when the verdict identifies the known defect), or catches no more than the do-it-yourself baseline, redesign the gate before PH6.
- During the alpha: if 3 of 5 partners say the do-it-yourself baseline is enough, stop or pivot. If median partner install time exceeds 30 minutes, fix install before adding features. Any credential exfiltration incident stops the alpha.

### Open questions

1. D-3 is the largest open question: it decides whether PH2 is worth building. Options and costs are under "Disputed decisions"; R0.10 supplies the evidence.
2. Is a pipeline file per repository right for teams with many repositories, or should pipelines live at team level?
3. Should evidence attached by the implementing run count toward gates at all, or only evidence from CI and an independent reviewer?
4. What counts as "human edits to the code" for the north-star and autonomy metrics when a person asks for changes and the agent makes them?
5. How do runs behave when a model provider is down: wait, fail, or route to another model (G7 arrives only in PH7)?
6. The PRD's 500 concurrent runs per workspace and runs that survive restarts mid-turn: are both needed at v1 for teams of 5 to 200? T3.11 measures what one control plane sustains, so the owner can set the scale target from data (proposed change 13).
7. May audit records ever be deleted under a retention policy, given G4's "immutable" audit log? T6.10 keeps tamper evidence either way; the PRD should say which (proposed change 17).

## 5. Proposed changes to the PRD

The traceability table above keeps the PRD's priorities. These are proposals for Draft v0.3, to be adopted or rejected by the author.

1. **Add the six gaps as requirements.** Human login (P0); a minimal approver and override permission (P0); the Tester agent role in the headline flow, or remove it from step 5; release recording on Done (P0 as "merge commit and GitHub deployment recorded", or remove it from step 7); opt-in telemetry and a metrics report for self-hosted installs (P0, because the MVP exit depends on it); cost handling when a runtime reports no cost (P0, under G2 and G3).
2. **Separate the two meanings of "role".** Keep "agent role" for the Core-concepts Role. Rename G8 to "Member permissions". Update the personas table, which says "role and skill management" for the tech lead.
3. **Re-word D3 and the Policy concept.** "Evaluated before each tool call" is only true for MCP traffic through the gateway and for tool paths the runtime's own permission system controls. Codex hooks can fail open and skip hosted tools [S6]; a Claude Code hook that fails or times out lets the action run unless `onFailure: "block"` is set [S2], and `PreToolUse` does not see commands a skill injects as it loads [S4]; Claude Code's sandbox covers shell commands only [S3]. Replace with the enforcement matrix from R0.3, marking each tool path as enforced, best effort or not enforced with its failure behaviour per runtime, and make the container and egress proxy the stated hard boundary. Re-word "require approval" in D3 to apply only to tool paths that can withhold an action until the approver answers (T4.13).
4. **Alternative P0 cut**, if the teardown confirms that multi-runtime orchestration is already common (risk 1). Move up from P1: B8 and F4 as a fixed Build, Verify and Review pipeline; B12 as a fixed retry cap; A5 as a plain checklist; C6 as Implementer and Reviewer only. Keep B6 at P0 in full (cancel, pause, resume, redirect, takeover). This puts the product's distinct bet, evidence gates, inside the MVP.
5. **Define B6 takeover** as "the branch, the transcript and a handoff note, resumed on the engineer's machine", not a live session moved between machines. Claude Code can resume from a transcript file [S1]; Codex resumes by session ID [S5].
6. **Demote from P0:** A4 offline edits, GraphQL from E9, and E2 Slack (keep notifications through webhooks, T2.8). These cost roughly 3 to 4 engineer-weeks (T2.2, T2.12, R5.1, T5.9, T5.10) and do not test any differentiation hypothesis.
7. **Phase 0 exit criterion.** Add "at least one item per working day passes a CI gate before review", so dogfood tests the gate bet, not only delegation. Reconcile "two consecutive weeks" with the 30-item proposal in `docs/plan.md`. Proposed change 15 is the full form of this.
8. **MVP exit criteria.** The autonomy rate depends on A5 and G6, both P1; use T6.5's stand-in definition or move them up. Consider about 20 runs per team per week instead of 50, as `docs/plan-validation.md` suggests. Add the replay-benchmark catch rate and a tolerable false-rejection rate, set before data (decision D-14).
9. **State the MCP versions supported:** `2026-07-28` and the handshake-based `2025-11-25` [S11], and say the gateway holds upstream credentials because MCP forbids token passthrough [S12].
10. **Name the GitHub gate.** Add to E1 or F3: the gate result is published as a single required check that branch protection enforces; note that branch protection accepts `successful`, `skipped` and `neutral` checks [S20], so myDevToDos requires explicit `success` from the expected producer, and that fork pull requests are out of scope at MVP [S13].
11. **Close the open question "independent project or internal tool"**: the PRD's own assumptions already say independent.
12. **Add the open-source competitors** (Vibe Kanban, It's a Plan, Multica, after T0.5 verifies them) and the do-it-yourself baseline to the landscape section, and reword differentiation hypothesis 1, which they already cover.
13. **Scale target.** 500 concurrent runs per workspace does not match 5 to 200-engineer teams on their own keys; set the figure from T3.11's measurement and partner data. Review 1's 25 is a judgment, not a measurement.
14. **Supply chain at P0.** With C4 at P1, only pinning (C2) protects at MVP. State that, and add "skills are materialized only from pinned versions; repository-provided skills are off by default; commands a skill injects as it loads are listed for review at import" to C2 (T4.7, T4.8). Note that `disableSkillShellExecution` does not cover bundled and managed skills [S4].
15. **Eight-week gate experiment** (decision D-13, option B). Insert before the PRD's release 1 a gate experiment on this repository: T1.15 (a fixed Verify gate, slices of F1 to F3 from T5.1 to T5.4 and T5.6) and T1.16 (an independent verdict, slices of B8 and F4 from T7.2 and T7.4) move into PH1, with the release 0 exit criterion changed to require a Verify gate with an independent verdict every working day for two public weeks. Moves: T1.15, T1.16 into PH1 (new); prototype slices of T5.1, T5.2, T5.3, T5.4, T5.6, T7.2, T7.4 forward. Defers: T2.1 to T2.3, T2.12, T4.6a, T4.6b, T4.9 to T4.12, T4.14, R5.1, T5.9, T5.10, T3.8, T6.1b, T7.3 until the result is reviewed. Cost: 1.2 to 2.0 engineer-weeks added, up to the same amount possibly rebuilt later; review 2's budget for the whole experiment is about 16 engineer-weeks over eight calendar weeks with two engineers.
16. **GitHub-authoritative work item**, needed only if D-3 is attach-first. Add a P0 requirement: "A work item may be a GitHub issue. GitHub is authoritative for its identity, title, body and pull request lifecycle; myDevToDos is authoritative for acceptance-criterion IDs, runs, stage policy, evidence and approvals. Closing an issue outside myDevToDos never marks a gate passed." Re-word A1 to A4 accordingly (A4 offline edits would apply only to myDevToDos-held fields), and say that A8's two-way sync is for migration, not for this mode. Tasks it changes: T1.2, T1.3, T2.5, T2.6, T5.5 (rewritten), T2.1 to T2.3 (deferred), parts of T9.4 and T5.4 (moved forward). Cost: a net saving of about 0.4 to 2.2 engineer-weeks on the MVP path (section 4, disputed decision 1).
17. **Requirement gaps the reviews found.** Each is covered by a task in this draft; the PRD should say it so the tasks are not invented requirements.
    - F1 and F3: a gate decision is bound to its expected producer, the head commit, the criteria revision and the policy revision, and a required check passes only on explicit `success` (R1.1, T5.1, T5.2).
    - Human login (gap 1): initial ownership is bound to an installer-held credential or a preselected identity (T1.1).
    - G2 and G3: cost after a resume is charged once per segment, and a resumed run's cap is the remaining allowance with headroom (T1.6, T4.3, T4.4).
    - D3: require-approval only on paths that can withhold an action (T4.13), as in proposed change 3.
    - D2: static upstream secrets never enter the run; a skill that needs a raw secret needs written admin acceptance (T4.14).
    - Compliance: retention covers runs, logs, transcripts and evidence; state whether audit records may be deleted, given G4's "immutable" (T6.10).
    - Scale: the target is set from a measurement (T3.11), as in proposed change 13.
    - Local runner (B3, P1): the recovery promise is "from the last acknowledged checkpoint; unpublished work on a lost machine is lost" (T8.1).
