# PRD: myDevToDos — Agent pipelines with evidence gates

Dec 8, 2026 · Luis Arano · Draft v0.3

## Changes in v0.3

The decisions recorded on Dec 8, 2026 in `docs/decisions/` are applied. The remaining review findings in `docs/plan.md`, `docs/plan-validation.md` and `docs/plan-discussion.md` are not.

- **Attach-first (decision 0003).** Work items stay in the team's tracker, GitHub Issues first. myDevToDos stores only what it adds: criteria, stage, runs, evidence and approvals. A1, A2, A4, A6 and A8 change, the Board concept becomes a run queue, E1 gains issues, and the standalone board leaves the MVP.
- **Gate experiment first (decision 0004).** Phase 0 now ends with an eight-week experiment on this repository: a fixed Verify gate with an independent reviewer verdict. Tracker breadth, GraphQL, Slack and the general MCP gateway wait until the experiment's result is reviewed.
- **No hosted tier (decision 0001) and Apache-2.0 with a DCO (decision 0002)** close two open questions.
- **v1 exit criterion.** "Three teams migrate fully from another tracker" cannot happen under attach-first. It becomes "Three teams still run 25 or more agent runs a week four weeks after installing".
- **G10** depends on an enterprise install asking for it, not on a hosted service.
- **Metrics.** Gate catch rate and false rejection rate are added for the experiment. Their targets are set before data is collected (decision D-14 in `docs/phases.md`).
- **Landscape.** A note names the open-source projects found so far. The teardown (T0.5 in `docs/phases.md`) replaces it.

## Changes in v0.2

Relative to Draft v0.1, which used the working title "Relay":

- Renamed the product to myDevToDos throughout. The pipeline file is now `mydevtodos.yaml`.
- myDevToDos is open source. Self-hosted deployment (G9) moves from P2 to P0 and is the default way teams run it. The hosted cloud sandbox is removed from the goals, the runner concept, B3, the architecture and the release plan.
- SOC 2, SSO, SCIM and data residency move to P2 and apply only if a hosted service is ever offered. G8 is split, the reliability, compliance and cost rows change, and SOC 2 leaves the v1 exit criteria.
- The platform fee is removed. Teams bring their own model keys and run everything on infrastructure they control.
- Time to first delegated run is measured from install and becomes the main adoption metric, with a matching installation requirement.
- Skills and MCP servers pulled from git are added as a supply-chain risk. Pinning a skill to a version (C2) is now also a security requirement.
- The landscape table still covers only commercial products. Open-source alternatives are not surveyed yet.
- The Phase 0 exit criterion adds dogfooding in public on the project's own repository.
- Open questions updated: open source is settled. New questions cover the license, the contributor agreement and a possible hosted tier.

The review findings and the proposed re-cut of P0 are not applied here. They are in `docs/plan.md`, pending the author's decisions.

## Summary

myDevToDos is a self-hosted layer over the tracker a team already uses, where an item moving through its stages is the software development lifecycle running: agents pick up work, plan it, build it, verify it and hand it to a human with evidence attached. The items stay in the host tracker, GitHub Issues first. myDevToDos holds the stages, the runs and the evidence, and it is the control surface for a team of humans and agents, not a record humans update after the fact.

The bet is that "tracker with agents" is already table stakes. Linear ships its own agent, skills, automations and a cloud coding agent, and GitHub ships a multi-vendor agent control plane. myDevToDos wins only if it is better on four specific things:

1. **Open runtime.** Any agent, any model, any compute, including your own laptop, CI runner or VPC. No lock-in to one vendor's sandbox or credits.
2. **Pipeline as policy.** Each column defines who (which agent role) works there, what skills and tools it may use, and what evidence is required to leave.
3. **Skills and MCP as managed assets.** Versioned, repo-backed, portable, permissioned per tool, and measured for whether they help.
4. **Evidence, not status.** "Done" means checks passed and artifacts are attached. Every run is traced, costed and replayable.

### Assumptions in this draft

- myDevToDos is an independent, open-source project built by a small team, for software teams of roughly 5 to 200 engineers.
- Teams run it self-hosted. No hosted service is planned in this draft.
- First users are teams already running coding agents (Claude Code, Codex, Cursor, Copilot) and gluing them to a tracker by hand.
- GitHub is the first code host, and GitHub Issues is where work items live. Teams do not move their issues to adopt myDevToDos. Claude Code and Codex are the first runtimes.
- The sequence is fixed: an eight-week experiment on the project's own repository proves the evidence gate before broader features are built.
- myDevToDos orchestrates agents. It does not build its own model or its own coding agent.
- No dates or headcount are set. The release plan is sequenced by scope and exit criteria.

## Problem and opportunity

Teams now run several coding agents at once, and the tracker is where that work should be coordinated. Today the coordination is manual, and five problems recur.

- **The tracker is a bystander.** Work starts in a terminal or IDE. The ticket is updated afterwards, if at all, so the board lags reality.
- **Agent setup is tribal.** Prompts, skills, MCP servers and permissions live in each developer's dotfiles. Two people assigning the same ticket get different results.
- **Vendor silos.** Each tracker and code host favors its own agent, sandbox and billing. Mixing runtimes means rebuilding the workflow per vendor.
- **Status is asserted, not proven.** An agent moving a card to Done says nothing about tests, review or deploy. Humans re-verify by hand.
- **No shared view of cost and quality.** Leads cannot answer which agent, model or skill delivers merged work for the least spend and rework.

The opportunity is a tracker designed around the unit that matters now: a run of an agent against a work item, under a policy, producing evidence.

## Landscape

Incumbents have moved fast on agents, so parity features are not a strategy. Facts below are from vendor pages read on Dec 8, 2026.

| Product | Where it stands on agents | What that leaves open |
| --- | --- | --- |
| [Linear](https://linear.app/changelog) | Native Linear Agent with skills and automations (formerly Loops), a cloud coding agent with bring-your-own-key, in-app code review (Diffs), a hosted MCP server with team scoping, and third-party agents assignable like teammates. Coding sessions bill model usage plus sandbox runtime. | Runs center on Linear's sandbox and credits. Skills are Linear's own. Workflow states are not gates with required evidence. |
| [Trello](https://www.atlassian.com/blog/trello/the-board-should-work-for-you) | Seven AI features for paid plans, announced Jul 30, 2026: board generation, card merging, checklists, focus time, images, due dates, widget cards. Also an MCP server. | AI handles board busywork. No delegation of engineering work, no runs, no code context. |
| [GitHub Agent HQ](https://github.blog/news-insights/company-news/welcome-home-agents/) | Mission control to assign and track agents from several vendors, an admin control plane for policy and audit, custom agents from AGENTS.md, and an MCP registry in VS Code. | Tied to GitHub and Copilot subscriptions. Planning and product context live elsewhere. |

Linear's own framing sets the bar: it reports coding agents installed in more than 75% of its enterprise workspaces and agents authoring nearly 25% of new issues ([Linear](https://linear.app/next)).

The table covers commercial products only. Three open-source projects were found on Dec 8, 2026 and are not torn down yet: Vibe Kanban (BloopAI, Apache-2.0; the company's closure was announced in April 2026), It's a Plan (AGPL-3.0 with a paid edition) and Multica (source-available). Notes and sources are in `docs/plan-validation.md`. The teardown task (T0.5 in `docs/phases.md`) replaces this paragraph with tested results.

### Differentiation hypotheses

These are bets to validate with a hands-on teardown of each product, including open-source alternatives. Hypothesis 2 is tested first, by the gate experiment on this repository.

1. Teams want one workflow across agent vendors and their own compute, not one per vendor.
2. Teams will trust agents with more work when columns enforce evidence gates.
3. Skills and MCP configuration should be shared team assets under version control, portable across runtimes.
4. Self-hosting and bring-your-own-everything matter to regulated and security-conscious teams. Being open source is what makes that credible.

## Goals, non-goals and principles

### Goals

1. A well-scoped work item goes from Ready to a reviewable pull request with no human keystrokes in between.
2. A team defines its agent setup once (roles, skills, tools, permissions) and every member gets the same behavior.
3. Any supported runtime can execute a run, on infrastructure the team controls (a developer machine, a CI runner or a server), with the same run queue and run view.
4. Every state change made by an agent carries evidence a human can check in under a minute.
5. Leads can see cost, cycle time and rework per agent, model, skill and work type.

### Non-goals

- Building a proprietary model, coding agent or IDE.
- Replacing the code host, CI or deployment system. myDevToDos drives and observes them.
- Replacing the team's issue tracker in the first releases. Items stay in GitHub Issues.
- General-purpose project management for non-software teams in v1.
- Roadmapping, OKRs and portfolio planning beyond projects and milestones in v1.
- Fully unattended merge to production by default. It is a policy teams can enable later.

### Product principles

- **Stages are the runtime.** An item entering a stage is an instruction, and agent progress moves the item. The item lives in the host tracker; its stage lives in myDevToDos and is mirrored there as a label.
- **Humans own intent and acceptance.** Agents own execution. Accountability always resolves to a named person.
- **Open by default.** Open-source code, open standards (MCP, Agent Skills, AGENTS.md), open API, exportable data, self-hosting as the default deployment.
- **Config is code.** Workflows, roles, skills and policies live in a repo and are reviewed like code.
- **Speed is a feature.** Keyboard-first, sub-100 ms interactions. Linear set this bar and myDevToDos must meet it.
- **Least privilege.** An agent gets the tools and scopes its column grants, nothing more.

## Users and personas

| Persona | Job to be done | What myDevToDos must give them |
| --- | --- | --- |
| Engineer (delegator) | Hand off well-defined work and review results | One-key delegation, live run view, fast diff and evidence review, easy takeover |
| Tech lead (workflow owner) | Decide what agents may do and how work flows | Pipeline editor, role and skill management, gate policies, quality and cost reports |
| Product manager | Turn requests into ready work and track delivery | Intake and triage agents, spec drafting, honest status without chasing people |
| Platform or security admin | Keep agent access safe and auditable | Central MCP and secret management, tool-level permissions, audit log, spend limits, single sign-on when an enterprise install needs it |
| Agent (non-human actor) | Receive scoped work with context, report progress | Stable API and MCP surface, structured work items, clear permissions, a way to ask a human |

Agents are a designed-for persona. Every screen a human uses has an equivalent, documented API and MCP tool.

## Core concepts

The run, not the ticket, is the central object. Everything else exists to scope, authorize or explain a run.

| Concept | Definition | Notes |
| --- | --- | --- |
| Workspace / Team | Tenant and its sub-groups | Teams own pipelines, hosts and budgets |
| Work item | An issue in the host tracker, with acceptance criteria, a target repository and a stage added by myDevToDos | The host owns title, body, labels and state. myDevToDos owns the criteria and everything the pipeline produces |
| Run queue | A view of work items by pipeline stage | Replaces the board while items live in the host tracker. A standalone board remains a later option |
| Pipeline | Ordered stages (columns) with rules | Defined in a `mydevtodos.yaml` file in the repo or in the UI, kept in sync |
| Stage | A column: entry conditions, assigned role, allowed skills and tools, exit gates | A stage is manual, agent-run or mixed |
| Role | A named agent configuration: runtime, model, instructions, skills, tool grants | Examples: Triager, Planner, Implementer, Reviewer, Tester, Release |
| Agent | An actor that fills a role | Has its own identity, never a borrowed human token |
| Run | One execution of an agent on a work item in a stage | Has status, trace, cost, artifacts, and a parent run if spawned by another |
| Skill | A versioned package of instructions and scripts (Agent Skills format) | Stored in a registry backed by git. Pinned per role |
| Connection | An authorized MCP server or native integration | Scoped per team, role and tool |
| Policy | Rules for permissions, approvals, budgets and gates | Evaluated before each tool call and each stage transition |
| Evidence | Artifacts proving a gate was met | Test results, diff, preview URL, review verdict, screenshots, logs |
| Runner | The compute that executes runs | A self-hosted runner the team operates (a server or CI runner), or a developer's machine |

Each field has one owner. The others copy.

| Field | Owner |
| --- | --- |
| Issue number, title, body, open or closed, host labels, human assignees, pull request lifecycle | Host tracker |
| Acceptance criteria with stable IDs, target repository | myDevToDos |
| Stage and stage history | myDevToDos, mirrored to the host as a label |
| Runs, traces, cost, evidence, gate decisions, approvals | myDevToDos |

## Functional requirements

P0 is required for the MVP, P1 for v1, P2 for later releases.

### A. Work items and the run queue

| ID | Requirement | Priority |
| --- | --- | --- |
| A1 | Run queue: the host tracker's items by stage, with keyboard navigation, filters and saved views | P0 |
| A2 | Work item detail: the host's issue with myDevToDos additions (agent assignee, criteria, runs, evidence). Type, priority, parents and dependencies stay in the host | P0 |
| A3 | Structured acceptance criteria as a checklist that agents and gates can reference | P0 |
| A4 | Real-time updates: runs, stages and evidence reach every open view without a reload | P0 |
| A5 | Readiness score: flags items lacking scope, criteria or repo context before an agent can take them | P1 |
| A6 | Projects, milestones and cycles, read from the host tracker | P1 |
| A7 | List, timeline and run-centric views over the same data | P1 |
| A8 | More hosts through the host adapter interface: GitLab, Jira and Linear. GitHub Issues comes first under E1 | P1 |
| A9 | Docs attached to projects, editable by agents with attribution | P2 |

### B. Agents, runs and orchestration

| ID | Requirement | Priority |
| --- | --- | --- |
| B1 | Assign a work item to an agent role, or let the stage auto-assign on entry | P0 |
| B2 | Runtime adapters: Claude Code and Codex first, then Cursor, Copilot and custom agents through an open adapter SDK | P0 (first two), P1 |
| B3 | Runners: a self-hosted runner, or the local developer machine | P0 (self-hosted), P1 (local machine) |
| B4 | Each run gets an isolated workspace: fresh branch or git worktree, scoped secrets, network policy | P0 |
| B5 | Live run view: plan, current step, tool calls, diff so far, cost so far | P0 |
| B6 | Steer a run: comment to redirect, pause, resume, cancel, or take over locally with the run's context | P0 |
| B7 | Agent asks a human: a blocking question appears on the card and in the inbox, and the run resumes on answer | P0 |
| B8 | Multi-agent pipelines: a stage's output is the next stage's input, with handoff notes | P1 |
| B9 | Parallel runs: fan one item out to several agents or models and compare results side by side | P1 |
| B10 | Sub-agents: a planner run splits an item into sub-items and dispatches them, respecting dependencies | P1 |
| B11 | Scheduled and event-triggered runs: cron, new issue, failed CI, new alert, PR comment | P1 |
| B12 | Retry and escalation rules: on failure, retry with another model or role, then escalate to a human | P1 |
| B13 | Per-item and per-project memory that agents read and append to, visible and editable by humans | P2 |

### C. Skills

| ID | Requirement | Priority |
| --- | --- | --- |
| C1 | Skill registry backed by git: each skill is a folder in the open Agent Skills format | P0 |
| C2 | Bind skills to roles and stages, pinned to a version. Pinning is also a security control | P0 |
| C3 | Sync skills to every supported runtime so the same skill works under Claude Code, Codex and others | P1 |
| C4 | Skill changes go through review, with a diff and a dry run against past work items before rollout | P1 |
| C5 | Skill analytics: usage, success rate, cost and rework for runs with and without each skill | P1 |
| C6 | Starter library: triage, spec writing, implementation plan, test-first build, code review, release notes, incident follow-up | P1 |
| C7 | Private and public sharing of skills across workspaces | P2 |

### D. MCP and connections

| ID | Requirement | Priority |
| --- | --- | --- |
| D1 | myDevToDos MCP server: every item, run and policy action available as tools, with read-only and scoped modes | P0 |
| D2 | MCP gateway: admins register remote and local MCP servers once. Agents reach them through myDevToDos with managed OAuth and secrets | P0 |
| D3 | Tool-level permissions per role and stage: allow, deny, or require approval | P0 |
| D4 | Catalog of vetted servers with one-click connect | P1 |
| D5 | Full log of tool calls with arguments and results, with redaction rules | P1 |
| D6 | Context budgeting: load only the tools a stage needs, to keep agent context small | P1 |
| D7 | Enterprise-managed authorization through the identity provider | P2 |

### E. Integrations

| ID | Requirement | Priority |
| --- | --- | --- |
| E1 | GitHub: issues as the source of work items, repos, branches, PRs, checks, reviews, stage mirrored as a label | P0 |
| E2 | Slack: create and delegate from a thread, run updates, approve from Slack | P0 |
| E3 | CI and deploy status as evidence: GitHub Actions first, then others | P0, P1 |
| E4 | GitLab and Bitbucket | P1 |
| E5 | Error and observability tools (Sentry, Datadog, PagerDuty) creating work items with context | P1 |
| E6 | Design and docs (Figma, Notion, Confluence, Google Drive) as context sources | P1 |
| E7 | Support and feedback tools (Zendesk, Intercom) feeding triage | P2 |
| E8 | Teams, Jira two-way sync for coexistence | P2 |
| E9 | Webhooks, REST and GraphQL API, CLI, and SDKs in TypeScript and Python | P0 (API, webhooks, CLI), P1 (SDKs) |

### F. Gates, review and verification

| ID | Requirement | Priority |
| --- | --- | --- |
| F1 | Exit gates per stage: required checks, required evidence types, required approver | P0 |
| F2 | Evidence panel on each card: tests, diff summary, preview link, screenshots, reviewer verdict | P0 |
| F3 | A card cannot enter Done unless its gates pass. Overrides are logged with a reason | P0 |
| F4 | Reviewer agent independent of the implementer: different role, and optionally a different model | P1 |
| F5 | Guided human review: changes grouped by intent, risk highlighted, acceptance criteria mapped to proof | P1 |
| F6 | Browser-based verification of UI work with recorded sessions | P2 |
| F7 | Auto-merge policy for low-risk classes of change once gates pass | P2 |

### G. Governance, cost and insight

| ID | Requirement | Priority |
| --- | --- | --- |
| G1 | Agent identities with their own credentials and least-privilege scopes | P0 |
| G2 | Bring your own model keys. Per-run cost tracking in tokens and currency | P0 |
| G3 | Budgets and spend limits per workspace, team, role and work item, with hard stops | P0 |
| G4 | Immutable audit log of every agent action and policy decision | P0 |
| G5 | Run traces with replay, exportable in OpenTelemetry format | P1 |
| G6 | Insights: cycle time, autonomy rate, rework, cost per merged item, by agent, model, skill and work type | P1 |
| G7 | Model routing rules: cheaper model for simple work, stronger model on retry or for risky paths | P1 |
| G8 | Roles and permissions | P1 |
| G9 | Self-hosted deployment of the full product, from one install | P0 |
| G10 | SSO, SCIM and data residency. Only needed if a hosted service is offered | P2 |

## Key flows

### Work item to merged pull request

1. A person opens or accepts an issue on the host tracker and adds acceptance criteria in myDevToDos. The readiness check confirms scope, criteria and target repo.
2. The item enters **Ready**. The stage auto-assigns the Planner role, which posts an implementation plan on the card.
3. If the pipeline requires plan approval, a human approves or comments. Otherwise the item advances.
4. In **Build**, the Implementer runs in an isolated workspace with the stage's skills and tools, and opens a draft PR.
5. In **Verify**, CI runs and the Reviewer and Tester roles post verdicts. Failures send the item back to Build with notes, up to the retry limit.
6. In **Review**, a human sees the diff, the evidence panel and the criteria-to-proof map, then approves or requests changes.
7. On merge and deploy, the item moves to **Done** with the release recorded.

At any step the agent can ask a blocking question, and a human can pause, redirect or take over.

### Intake and triage

1. A request arrives from Slack, an alert, a support tool or the API.
2. The Triager role deduplicates it, labels it, links related items and code, and drafts acceptance criteria.
3. It routes the item to a team with a confidence level. Low-confidence items wait in a human triage queue.

### Workflow change

1. A lead edits the pipeline, a role or a skill in the UI or in `mydevtodos.yaml`.
2. myDevToDos opens a change with a diff and dry-runs it against recent work items.
3. After approval, the new version applies to new runs. In-flight runs finish on the old version.

## Non-functional requirements

| Area | Requirement |
| --- | --- |
| Performance | UI interactions under 100 ms at p95. Run queue with 1,000 tracked items loads in under 1 second. Run start under 30 seconds on self-hosted runners |
| Installation | From a fresh install to a first agent run in under 15 minutes, with one install command, a repository connection and a model key |
| Reliability | The control plane is designed for 99.9% availability on adequate infrastructure. Runs survive control-plane restarts and resume from the last checkpoint |
| Security | Sandboxed runs, default-deny network egress, short-lived scoped credentials, secrets never written to traces, prompt-injection defenses on tool results. Skills and MCP servers pulled from git are treated as a supply chain: pinned versions and a record of where each version came from |
| Privacy | Team code and data are not used for model training. Teams choose the model provider and region |
| Compliance | Audit log export. Data retention controls. SOC 2 Type II only if a hosted service is offered |
| Scale | 500 concurrent runs per workspace at v1. Horizontal scaling of runners |
| Cost | Model spend passes through on team-owned keys. There is no platform fee. Runners and storage are the team's own cost |
| Portability | Full export of criteria, runs, skills and config. Items are already in the host tracker. Config is plain files in git |
| Accessibility | WCAG 2.1 AA for the web app. Complete keyboard operation |

The numeric targets are starting proposals to confirm during design.

## Architecture overview

myDevToDos separates a control plane that decides from runners that execute, so the same pipeline works on a developer machine, a CI runner or a server the team controls.

```mermaid
flowchart TB
    subgraph Clients
        web["Web app<br/>Run queue, run view, review"]
        cli["CLI, API and Slack<br/>Delegate and approve anywhere"]
        ext["External agents<br/>Through the myDevToDos MCP server"]
    end

    subgraph CP["Control plane"]
        graphsync["Run ledger and sync<br/>Items, stages, live state"]
        orch["Orchestrator<br/>Schedules runs, moves cards"]
        policy["Policy engine<br/>Permissions, gates, budgets"]
        skills["Skill registry<br/>Versioned skills from git"]
        gateway["MCP gateway<br/>Tool access, auth, logging"]
        traces["Trace and cost store<br/>Every run, replayable"]
    end

    subgraph Runners["Runners, with adapters for Claude Code, Codex and other runtimes"]
        selfhosted["Self-hosted runner<br/>Your server, VPC or CI"]
        local["Developer machine<br/>Local takeover and debugging"]
    end

    subgraph External["External systems"]
        codehost["Code host and CI<br/>GitHub first"]
        models["Model providers<br/>Team-owned keys"]
        mcp["MCP servers and tools<br/>Reached through the gateway"]
    end

    Clients -->|assign, steer, review| CP
    CP -->|dispatch runs, enforce policy| Runners
    Runners -->|code, model calls, tool calls| External
```

In a self-hosted install, the control plane and the runners both run on infrastructure the team controls.

People and outside agents act on the control plane. The orchestrator dispatches runs to a runner, and every tool call passes the policy engine and the MCP gateway on its way out.

- **Event-sourced run ledger.** Every change to an item's stage, runs and evidence is an event, which gives real-time updates, audit and replay from one log.
- **Durable orchestration.** Runs are checkpointed workflows that survive restarts and wait on humans without holding compute.
- **Thin runtime adapters.** An adapter starts a runtime, injects skills and MCP config, streams events back and maps them to a common run schema.
- **Gateway in the path.** Agents never hold long-lived third-party credentials. The gateway mints scoped, short-lived access per run.
- **Config in git.** `mydevtodos.yaml`, roles and skills sync both ways between the repo and the UI.

## Success metrics

The north-star metric is merged work items per week that an agent carried from Ready to an approved PR without human edits to the code.

| Metric | Definition | Target at v1 |
| --- | --- | --- |
| Autonomy rate | Share of agent-assigned items merged with no human code edits | 50% for items that passed the readiness check |
| First-pass gate rate | Share of runs that pass Verify without a retry | 60% |
| Gate catch rate | Share of candidates with a known defect that Verify stops before human review | Set before data is collected |
| False rejection rate | Share of clean candidates that Verify stops | Set before data is collected |
| Rework rate | Share of agent-merged items reopened or reverted within 14 days | Under 5% |
| Review time | Median human time from Review entry to decision | Under 10 minutes |
| Cost per merged item | Model plus runner cost, by work type | Visible for 100% of runs. Trend down quarter over quarter |
| Time to first delegated run | From install to first agent run. This is the main adoption metric | Under 15 minutes |
| Weekly active teams | Teams with at least 5 agent runs in a week | Set after beta baseline |
| Skill reuse | Share of runs using a shared team skill | 70% |

Targets are proposals. Baselines come from the design-partner beta.

For an open-source project, installs that reach a first run matter more than sign-ups, and weekly active teams measures whether teams stay.

## Release plan

Each phase ships only when its exit criteria are met. Dates are open until team size is known.

| Phase | Scope | Exit criteria |
| --- | --- | --- |
| 0. Prototype and gate experiment | GitHub Issues attach, one fixed pipeline (Build, Verify, Review), Claude Code adapter on a local or self-hosted runner, draft PR link, fixed Verify gate with an independent reviewer verdict, evidence view | The team builds myDevToDos using myDevToDos for two consecutive weeks, in public on the project's own repository. The gate experiment's result (catch rate, false rejections, time to decision, cost) is reviewed before tracker breadth work starts |
| 1. MVP (private alpha) | All P0 items: self-hosted install, self-hosted runners, Codex adapter, live run view and steering, skill registry, myDevToDos MCP server, MCP gateway with tool permissions, gates and evidence, GitHub and Slack, budgets, audit log | 5 design-partner teams run 50 or more agent runs a week each, on infrastructure they operate. Autonomy rate above 30% |
| 2. v1 (public beta, then GA) | P1 items: multi-agent pipelines, parallel runs, triggers, skill analytics and dry runs, more hosts, more runtimes and code hosts, insights, roles and permissions | Rework rate under 5%. Three teams still run 25 or more agent runs a week four weeks after installing. Weekly active teams at or above the target set after the beta baseline |
| 3. v2 | P2 items: SSO, SCIM and data residency, auto-merge policies, browser verification, skill sharing across workspaces, docs, memory | Set at v1 GA from user demand |

### What the MVP deliberately leaves out

A standalone board waits: items live in the host tracker. Cycles, timeline views, docs and insights dashboards wait for v1. The MVP proves one thing: a gated pipeline with open runtimes produces mergeable work a team trusts.

## Risks and open questions

| Risk | Why it matters | Mitigation |
| --- | --- | --- |
| Incumbents close the gap | Linear and GitHub ship agent features monthly | Compete on openness, gates and self-hosting, which cut against their business models. Re-run the teardown each quarter |
| Two products in one | A fast tracker and an agent orchestrator are each hard | Build the agent layer first and leave the items in the host tracker. A standalone tracker stays behind the host adapter interface |
| Runtime churn | Agent CLIs and protocols change often | Thin adapter SDK, contract tests per runtime, standards over private APIs |
| Agent quality is outside our control | Poor runs get blamed on myDevToDos | Readiness checks, gates, independent review, clear attribution of failures to model, skill or spec |
| Supply chain through skills and MCP servers | A skill is instructions and scripts pulled from git, and it runs with the agent's access. A changed or malicious skill or server is a path to code execution | Pin skills to a version (C2), record where each version came from, review skill changes (C4), default to the team's own registry |
| Security incident | Agents hold repo and tool access | Sandboxing, default-deny egress, scoped credentials, approval for risky tools, third-party penetration test before GA |
| Cost surprises | Runaway runs burn budget | Hard budget stops, per-run estimates, loop detection |
| Host dependency | GitHub Issues comes first, so teams on other trackers wait | The host adapter interface (A8) keeps GitLab, Jira and Linear possible |

### Open questions

- [ ] Is myDevToDos an independent project or internal tool that is open-sourced? This changes integration priorities.
- [ ] Team size and target date for the MVP?
- [x] Which license, and which contributor agreement (CLA or DCO)? Apache-2.0 with a Developer Certificate of Origin (decision 0002).
- [x] Will there ever be a hosted or paid tier? None planned. If one is planned, SOC 2, SSO and data residency return to the roadmap (decision 0001).
- [x] Standalone tracker from day one, or an agent layer on top of Linear, Jira and GitHub Issues first? The agent layer first, on GitHub Issues (decision 0003).
- [ ] How do people sign in to a self-hosted install? Default in `docs/phases.md` (D-8): GitHub OAuth.
- [ ] Which runtime after Claude Code and Codex: Cursor, Copilot, or a generic adapter?
- [ ] The name is myDevToDos. Still to check: availability on package registries (npm, Docker Hub, PyPI, Homebrew), a domain, and a trademark.

## Sources

- [Linear changelog](https://linear.app/changelog)
- [Linear: what's next](https://linear.app/next)
- [Trello AI features announcement](https://www.atlassian.com/blog/trello/the-board-should-work-for-you)
- [GitHub Agent HQ announcement](https://github.blog/news-insights/company-news/welcome-home-agents/)
