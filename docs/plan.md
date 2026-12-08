# myDevToDos: proposed plan (draft for validation)

Dec 8, 2026 · Draft · Status: proposal. Not adopted. Validated on Dec 8, 2026 by an independent reviewer. Its findings and the facilitator's checks are in `docs/plan-validation.md`. Not yet revised.

This plan is the result of a review of PRD Draft v0.1 (now `docs/PRD.md`, Draft v0.2) by a facilitator and a second model acting as thought partners. It is updated for three facts the author confirmed on Dec 8, 2026: the product is named myDevToDos, it targets teams, and it is open source.

Nothing here changes the PRD until the author adopts it. "PRD change" below means a proposed edit for Draft v0.3.

## Verdict

The core idea is strong and the P0 list undercuts it. As scoped, the MVP builds the parts that do not differentiate myDevToDos (a full tracker, hosted infrastructure) and defers the parts that do (a multi-stage pipeline with evidence gates) to P1.

Recommendation: do not build from the current P0 list. Resolve the tracker-or-layer question first, then cut the first release to one gated pipeline.

## 1. Findings both reviews agree on

1. **The headline flow depends on P1 requirements.** "Work item to merged pull request" uses five requirements marked P1: A5 (readiness check), B8 (stage-to-stage handoff), B12 (retry limit), F4 (independent reviewer) and F5 (criteria-to-proof map). Without B8 and F4, the P0 pipeline is one Implementer run plus CI, which the incumbents already ship. The MVP section says it proves "a gated pipeline", so the MVP cannot prove its own claim as scoped.
2. **P0 contradicts its own mitigation.** The risk table says "keep the tracker minimal in MVP". P0 now holds 28 requirements (A1–A4, B1–B7, C1–C2, D1–D3, E1–E3, E9, F1–F3, G1–G4, G9). Tracker sync is P1 (A8) and P2 (E8), so a team would have to leave its tracker to try myDevToDos.
3. **The MVP exit criteria rest on P1 features.** Autonomy rate is defined for items that passed the readiness check (A5, P1) and is computed by the insights in G6 (P1). Without starter roles (C6, P1) it partly measures each team's own prompt-writing. The five design-partner teams appear in no plan, and recruiting them is the real critical path.
4. **D3 and the Policy concept over-promise.** "Evaluated before each tool call" holds for MCP traffic routed through the gateway. Shell, file and git calls made by the runtime itself can only be constrained by the runtime's own hooks or by the runner's sandbox. PRD change: say which tool calls are enforced where.
5. **Phase 0 dogfoods table stakes.** Its exit criterion is two weeks of building myDevToDos with myDevToDos on a board, one adapter and a PR link. That tests delegation, not the evidence-gate bet (differentiation hypothesis 2).
6. **The wedge needs a specific user.** Hypothesis: a tech lead at a 20 to 100 person GitHub-based team whose developers use more than one coding agent on runners the team controls, and who reviews agent pull requests by hand. This is unvalidated and may be narrow.
7. **No metric tests the evidence-gate bet.** The metrics measure autonomy, cost and rework, not whether the Verify stage catches bad work. See section 4.
8. **B6 is under-defined.** "Take over locally with the run's context" is easy on a local runner and hard anywhere else, because session state is specific to a runtime and a machine. PRD change: define takeover as the branch, the run transcript and a handoff note, not a live session moved between machines.

## 2. Proposed re-cut of P0

| | Requirements |
| --- | --- |
| Cut from P0 | A1, A2 and A4 as a full tracker, replaced by a run queue over items in the host tracker. E2 Slack. GraphQL from E9. Managed OAuth from D2: inject per-stage MCP configuration from the team's own secret store instead |
| Keep in P0 | A3. B1, B2, B4, B5, B7. B3 local and self-hosted runners. C1, C2. D1 and D3, trimmed. E1, E3. E9 as REST, webhooks and CLI. F1–F3. G1–G4, with G3 as a hard stop per run and per workspace. G9 self-hosted install |
| Move up from P1 | B8 and F4, as a fixed Build → Verify → Review pipeline. B12, as a fixed retry cap. A5, as a plain checklist. C6, as three starter roles: Planner, Implementer, Reviewer. Enough of G6 to compute the exit metrics. A8, for one host only: GitHub Issues |
| Done in Draft v0.2 | G9 moved to P0. Cloud sandbox removed. G8 split. SOC 2, SSO, SCIM and data residency made conditional on a hosted service |

Why GitHub Issues as the one host: E1 is already P0, the evidence lives on the pull request, and the project can run its own development through it in public. The risk is that it puts myDevToDos on GitHub Agent HQ's ground.

Why not Linear or Jira two-way sync at P0: a sync engine is a large product of its own, and it would replace one oversized build with another.

## 3. Next steps

Order matters more than dates. The calendar assumes several engineers; see the note at the end.

**Week 1: decide and recruit**

1. Decide the fork: standalone tracker, or agent layer first. Default: attach first. Evidence: interviews with 8 to 10 leads who run agents today, asking whether they would switch trackers for this. Stronger evidence: one of them pilots an attached version.
2. Decide the license and the contributor agreement, and add a `LICENSE` file before the first external contribution. Check the name on the package registries and for a domain.
3. Start design-partner recruiting: a list of 20 candidate teams, aiming for 5 that use more than one runtime on runners they control.
4. Tear down the competition with the same five real tasks: Linear's agent, GitHub Agent HQ, and the open-source alternatives, which have not been surveyed. Four questions for each: Can it run on the team's own compute? Can a state transition require evidence? Do skills work across runtimes? Does it support more than one runtime?

**Week 2: spike, size, rewrite**

5. Two technical spikes:
   - Skill portability (C3, B2): run the same two or three skills on Claude Code and Codex against the same tasks, and compare behavior.
   - Tool-call control (D3): find out what each runtime lets you enforce for its own tool calls, beyond MCP traffic.
6. Size every P0 requirement in engineer-weeks, then set dates. Both reviews' effort estimates are judgments, not measurements.
7. Write PRD Draft v0.3 with the adopted re-cut, exit criteria that depend only on P0, the metrics in section 4, a re-scoped D3 and B6, and the open questions ordered by dependency.

**Weeks 3 to 6: build the thin slice**

8. Build: `mydevtodos.yaml` with a fixed Build → Verify → Review pipeline; one adapter (Claude Code) on a local or self-hosted runner; the pull-request evidence panel; a run queue with live trace and cost per run; a hard stop per run; three starter roles.
9. Dogfood in public on the project's own repository for 30 or more items, so the run is a live demo.
10. End of week 6: review against thresholds fixed in week 1 (section 5).

**Weeks 7 to 13: alpha**

11. Add the second adapter and one-host sync. Onboard 3 teams, then 5, each on infrastructure it operates.

Team size: with 1 to 2 people, attach-first is the only viable path and the calendar stretches two to three times. With 5 to 8 people, split after the spikes into a control-plane track and an adapters and gate-engine track.

## 4. Metrics

The riskiest assumption to test first: can an independent Verify stage plus fixed exit gates catch enough bad agent code, across both runtimes, that engineers review the resulting pull request without re-verifying locally?

Add to the PRD:

| Metric | Definition | Why |
| --- | --- | --- |
| Gate rejection rate | Share of Build runs sent back by Verify | Shows whether Verify filters a meaningful volume |
| First-touch merge rate | Share of runs that passed Verify and were merged by a human without changes | Shows whether what Verify approves can be trusted |
| Fair-rejection check | On a sample of rejected runs, a one-click "was this rejection fair?" | Catches a noisy gate that the two rates above miss |
| Review time against baseline | Median review time for gated agent pull requests, compared with each team's own baseline for ungated ones | The PRD target is under 10 minutes |

Already done in Draft v0.2: time to first delegated run is measured from install. Still open: autonomy rate needs a P0 readiness check and a way to compute it.

## 5. Kill and pivot criteria

Set the thresholds before collecting data, so they are not chosen afterwards. Starting proposals:

- Tracker or layer: if fewer than 3 of 10 interviewed leads would switch trackers for this, do not build the standalone board first.
- Gate value: stop or redesign the gate engine if review time is not lower than each team's baseline, or if more than 3 in 10 sampled rejections are unfair.
- Adoption: after week 4 of the alpha, stop or pivot if fewer than 3 of the first 5 teams still run it weekly.

## 6. Decisions for the author, in dependency order

1. Standalone tracker first, or agent layer first? Recommended: attach first, with GitHub Issues as the host.
2. License and contributor agreement.
3. Will there ever be a hosted or paid tier? This decides whether SOC 2, SSO and data residency come back.
4. Team size and target date.
5. Independent project, or internal tool that is open-sourced?
6. Third runtime after Claude Code and Codex. For an open-source project, consider putting an open-source runtime ahead of Cursor and Copilot.

## 7. Where the two reviews disagreed

- **Does the tracker fork wait on "product or internal tool"?** No. Attaching to an existing tracker is the right default either way.
- **The gate metric.** A "gate catch rate" needs humans to audit rejected runs. Resolved with the pair of rates in section 4 plus a sampled check.
- **Local takeover (B6).** Spike it, or redefine it? Resolved: redefine it, and spend half a day confirming what each runtime's resume mechanism needs.
- **Sync.** Move Linear two-way sync to P0 (second review) or one host only (facilitator)? The plan takes one host. This is the least settled point.
- **Cutting the cloud sandbox.** The facilitator warned about slower onboarding and lost runner-time revenue. Moot since the product became open source and self-hosted; the 15-minute install target now carries onboarding.

## 8. Limits of this plan

- The competitive claims in the PRD's landscape table have not been checked against their sources.
- Open-source alternatives have not been researched.
- Effort estimates and thresholds are judgments.
- The plan assumes teams want to run agents on infrastructure they control. That is the PRD's hypotheses 1 and 4, not a validated fact.
- Runtime capabilities assumed in the spikes (hooks, sandbox modes, resume) must be confirmed against the current versions.
