# Validation of docs/plan.md

Dec 8, 2026 · Validator: `cursor/claude-opus-5-5`, an independent reviewer that read `docs/PRD.md` (Draft v0.2) and `docs/plan.md` in full and modified nothing. Sections 1 to 10 are its output, unchanged apart from link paths. The facilitator's checks follow at the end.

## 1. Verdict

**Go ahead, with specific changes.** The plan's main diagnosis is right and should stay. P0 builds a tracker nobody asked for and pushes the gated pipeline, which is the product's real bet, back to P1. Its re-cut fixes most of that. Five things need fixing before anyone builds:

- The re-cut quietly drops B6 and leaves D2 undefined.
- The thin slice ships one adapter, so it cannot test the plan's own riskiest assumption. That assumption says "across both runtimes."
- Attach-first on GitHub puts the MVP up against a do-it-yourself setup the plan never names: the vendors' own GitHub Actions integrations, self-hosted Actions runners and branch-protection required checks.
- Dogfooding in public with GitHub Issues as the work queue opens a prompt-injection hole, and the plan has no security step before it.
- Most adoption metrics can't be measured on self-hosted installs without telemetry, and there is no telemetry decision.

## 2. Errors and false assumptions

**The plan's claims, checked against the PRD:**
- **The 28-requirement P0 count is correct.** I get 28 counting partial-P0 items (B2, B3, E3, E9) once each.
- **Finding 1 is right but incomplete.** Step 5 of the headline flow also needs a **Tester role**, and no requirement backs it. Step 7 ("release recorded") also has no requirement. "Deploy status as evidence" (E3) is P0 only for GitHub Actions CI. Step 2 needs a Planner stage. The re-cut keeps the **Planner** starter role but its fixed pipeline is Build → Verify → Review, so the Planner has no stage. Either add a Plan stage or drop the role. I'd drop it.
- **The re-cut leaves B6 out of every row.** It is not cut, not kept, not moved. Finding 8 and step 7 assume B6 still exists. Cancel and pause are safety controls that sit next to G3. Keep cancel, pause and resume at P0. Define takeover as branch plus transcript plus handoff note, as finding 8 proposes.
- **D2 is half-specified.** The plan cuts "managed OAuth from D2", and D2 appears nowhere else. If the gateway goes, D3 has no enforcement point even for MCP traffic. Two PRD statements also become false for the MVP: "Agents never hold long-lived third-party credentials" (architecture) and "evaluated before each tool call" (the Policy concept). Cutting the gateway is the right call. The PRD has to say so honestly.
- **Moving A8 up "for one host only" is a mislabel.** A8 is import plus two-way sync during migration. With attach-first, GitHub Issues is the system of record, not an import source. Call it a new requirement: "items live in GitHub Issues."
- **Riskiest assumption vs. step 8.** The test is defined "across both runtimes", but weeks 3–6 build only the Claude Code adapter. The week-6 review therefore can't judge it.
- **Decision 5 is already answered.** The PRD assumes "an independent, open-source project." Close it, both here and in the PRD's open questions.

**Errors in PRD v0.2:**
- **The landscape sourcing contradicts itself.** The landscape section says "Facts below are from vendor pages read on Dec 8, 2026," while plan §8 says the claims weren't checked. One of the two is false. Until they're checked, treat "formerly Loops," "75% of enterprise workspaces" and the Agent HQ subscription claim as unverified.
- **G10 says SSO is "only needed if a hosted service is offered."** That's wrong. A self-hosted multi-user instance still needs human login, through OIDC or GitHub OAuth at minimum. **No P0 requirement covers human authentication at all.**
- **F1 needs a "required approver" and F3 logs overrides**, but human permissions (G8) are P1. Someone has to be allowed to approve and override at P0. "Role" is also overloaded: it means both agent roles and human roles in G8. Rename one of them.
- **G2 and G3 assume API keys.** Many teams run Claude Code and Codex on seat subscriptions. Those runs report no per-token cost, so hard stops can't be enforced. Running subscription logins on shared runners may also break vendor terms. This is unverified, so check it.
- **"Runner cost" in cost per merged item can't be observed** on infrastructure the team owns.
- **The "500 concurrent runs per workspace" scale target** doesn't fit 5–200 engineer teams using their own keys. Drop it.

## 3. Biggest gaps

1. **No do-it-yourself baseline.** The real alternative to the attach-first slice is the vendors' GitHub Actions integrations, self-hosted runners, branch protection and CODEOWNERS. That costs nothing. The plan never says what a myDevToDos gate does that a required status check doesn't. My answer would be: an independent verifier agent, criteria mapped to evidence, pinned skills, and cost stops. The plan should write that down and test it.
2. **No threat model.** Public issues are untrusted input to an agent that has write access.
3. **No offline gate evaluation.** Run historical PRs with known defects, including reverted ones, through Verify. With 30 dogfood items and 5 teams, live rates are statistical noise.
4. **No telemetry or data-sharing policy.** This needs an opt-in telemetry decision plus a data agreement with each design partner.
5. **No stack decision.** A durable workflow engine and an event-sourced store weigh directly on the 15-minute install. If Temporal or a similar engine is being considered, it has to fit "one install command."

## 4. Top five risks, ranked

| # | Risk | Mitigation |
|---|---|---|
| 1 | **The wedge collapses into GitHub-native do-it-yourself or Agent HQ.** Attach-first on GitHub means competing on GitHub's own ground. | Put the do-it-yourself setup into the week-1 teardown as a sixth "product." Make the myDevToDos gate a single required status check (for example `mydevtodos/gates`) that branch protection enforces, so it builds on GitHub instead of copying it. Kill criterion: 3 of 5 partners say do-it-yourself is enough. |
| 2 | **Prompt injection and supply chain during public dogfooding.** | Write a threat model before week 3. Only issues a maintainer labels can enter Ready. Build runs get no secrets and a container with default-deny egress. Verify gets read-only tokens. Skills are pinned to a commit SHA. Add `SECURITY.md` with a disclosure contact. |
| 3 | **Maintenance capacity against monthly runtime churn, with no revenue.** | Write one adapter contract with conformance tests run nightly against the latest CLIs. Freeze at two runtimes until outside contributors maintain a third. Settle team size (decision 4) before sizing anything. |
| 4 | **Gate value can't be shown with the data the plan collects.** | Build the offline replay benchmark in weeks 3–6. Report catch rate on seeded defects alongside the live rates. |
| 5 | **Design-partner recruiting, and a bar of 50 runs a week.** | Start recruiting on day 1 (the plan already does). Lower the alpha bar to about 20 runs per team per week. Sign data-sharing terms before onboarding. |

## 5. Open-source specifics

- **License:** use **Apache-2.0 with a DCO.** It includes a patent grant, it's what regulated enterprises accept (and hypothesis 4 targets them), and a DCO adds little contributor friction. Use AGPL plus a CLA only if a hosted tier is a real intention, so decision 3 has to come *before* decision 2. The repo is public with no LICENSE file, which means all rights reserved. Add the license before the first code commit, not before the first external contribution.
- **Distribution:** Docker Compose for one node, a GitHub App created through the manifest flow (self-hosters have to register their own app, which is the biggest hurdle to the 15-minute target), and a CLI through Homebrew and npm. Helm later.
- **Contribution model:** the natural contribution surfaces are adapters and the starter skills (C6). Before going public, add CONTRIBUTING, a code of conduct, issue labels and `SECURITY.md`.
- **Real competitors** (candidates I haven't verified): Vibe Kanban (an open-source kanban for orchestrating coding agents), OpenHands' GitHub issue resolver, the official Claude Code and Codex GitHub Actions, and open-source trackers such as Plane, Huly and OpenProject. Vibe Kanban is likely the closest.
- **The name:** "myDevToDos" reads as a personal to-do app, which clashes with a team product. Add a positioning check to the registry and domain check.

## 6. Scope re-cut, item by item

**Cut:**
- **Full tracker (A1, A2, A4): agree.** A4's offline edits were never MVP material.
- **E2 Slack: agree.**
- **GraphQL: agree.**
- **Managed OAuth / the gateway (D2): agree to cut the gateway,** as long as the PRD admits the credential and enforcement limits listed in section 2.

**Kept:**
- **A3: agree.** Specify it as a GitHub task list in the issue body.
- **B1: agree.** Use a label as the stage trigger.
- **B2: disagree on order.** Ship both adapters in the thin slice.
- **B4: agree.** Scope "network policy" down to container egress allowlists.
- **B5: trim.** An event tail plus cost; drop "diff so far," since the PR already shows it.
- **B7: agree.** It's cheap: the question goes in an issue comment and the run resumes on reply.
- **C1 and C2: agree.**
- **D1: trim** to the four tools that runs need: read item, post plan, ask human, attach evidence.
- **D3: agree, trimmed.**
- **E1, E3 and E9 (as REST, webhooks and CLI): agree.**
- **F1–F3: agree.** Enforce F3 as a required check that blocks merge.
- **G1–G4: agree.** "Immutable" can mean an append-only event table.
- **G9: agree.** Define it as Docker Compose.

**Missing from the kept list:**
- B6 (cancel, pause, resume).
- Human login.
- A minimal approver permission.

**Moved up:**
- **B8 and F4: strongly agree.** They are the product.
- **B12: agree.**
- **A5 as a checklist: agree.**
- **C6: agree, but with Implementer and Reviewer only**, unless a Plan stage is added.
- **Enough of G6: agree.** Specify it: autonomy, gate rejection and first-touch merge rates computed from PR commit authors (G1 identities make that possible) and merge events.
- **A8:** relabel it, as noted in section 2.
- **F5:** correctly left out.

## 7. Next steps (section 3)

- **Week 1 is over-loaded.** It packs 8–10 interviews, a list of 20 candidate teams, a five-task teardown of three or more products, the license and the name check into five days. Spread interviews and teardown across weeks 1–3.
- **The tracker fork is decided before the evidence.** Attach-first is defaulted in week 1 and built in week 3 whatever the interviews say. Either admit the decision is made (I would; attach-first is right) or delete the 3-of-10 kill criterion, which is decorative.
- **Missing before week 3:** the threat model, LICENSE and `SECURITY.md`, and capturing review-time baselines from each team's GitHub history.
- **Move the second adapter into weeks 3–6.**
- **Reconcile Phase 0's exit criterion** (two weeks of dogfooding) with step 9 (30 or more items).
- **Four weeks for the thin slice assumes "several engineers."** The PRD assumes a small team, so expect two to three times longer, as the plan itself says.

## 8. Metrics and kill criteria (sections 4 and 5)

- **Gate rejection rate can be measured but means nothing alone.** A high rate could mean a good filter or a bad Build stage. Pair it with the replay catch rate.
- **First-touch merge rate needs a rule for agent reruns.** If a human requests changes and the agent fixes them, decide now whether that counts as "changes."
- **Review time:** GitHub gives wall-clock latency, not human effort. Rename it, or add a self-reported effort field.
- **Fair-rejection check: keep it,** as a checkbox in the PR comment.
- **Weekly active teams and time to first delegated run can't be measured** outside design partners without opt-in telemetry.
- **Drop skill reuse at 70%.** The starter roles ship skills by default, so the number would just measure the default.
- **Add kill criteria for:**
  - cost per merged item above an agreed share of the human cost;
  - any security incident during the alpha that involves credential exfiltration;
  - median install time above 30 minutes for partners.

## 9. Decisions (section 6)

**Decide before any build work, in this order:**
1. Hosted tier (decision 3). Recommend "none planned; revisit at v1 GA."
2. License (decision 2). Apache-2.0 with a DCO.
3. Tracker or layer (decision 1). Attach to GitHub Issues.
4. Team size (decision 4).

**New decisions to add:**
- Telemetry: opt-in, anonymous counts.
- Subscription logins vs. API keys: API keys only at MVP.
- Human authentication: GitHub OAuth.
- Where gates are enforced: a GitHub required check.

**Already answered or deferred:**
- Decision 5: already answered (independent project). Close it.
- Decision 6: defer until after the alpha. Prefer a generic CLI adapter over any one vendor.

## 10. What the plan missed in PRD v0.2

- The open question "independent or internal tool" contradicts the PRD's assumptions.
- The platform-admin persona still promises "SSO", while G10 makes SSO hosted-only.
- The NFRs aren't re-cut for attach-first: a 5,000-item board, 100 ms board interactions, 500 concurrent runs, and runs that resume from checkpoints after a control-plane restart are all heavy for an MVP.
- The workflow-change flow relies on dry runs (C4, P1) and on versioned in-flight runs, with no P0 support.
- "The board is the runtime" is a product principle that attach-first contradicts. Restate it as "the work item is the runtime."
- The supply-chain mitigation leans on C4 review, which is P1. At P0, only pinning (C2) protects.

## Facilitator's checks (Dec 8, 2026)

Checked against the files:

- B6 is absent from all three rows of the re-cut in `docs/plan.md` section 2, while finding 8 and step 7 still rely on it. Confirmed.
- The PRD names a Tester role only as an example in Core concepts and in step 5 of the headline flow. No requirement defines it. Confirmed.
- No requirement in the PRD covers human login. The only match for "OAuth" is D2, which is about agents. Confirmed. This gap was already in Draft v0.1.
- The PRD's assumptions call the project independent, and its first open question asks whether it is. Confirmed.
- `docs/plan.md` section 4 states the riskiest assumption "across both runtimes", and step 8 builds one adapter. Confirmed.
- D2: the plan cuts "managed OAuth from D2", not the whole gateway. The validator read it as cutting the gateway. Its concern still holds, because the plan's replacement, injecting MCP configuration straight from the team's secret store, also bypasses the gateway. That leaves D3 with no enforcement point for MCP traffic. The plan's wording is ambiguous on this.
- Landscape sources: not a contradiction. The sentence in the PRD is the author's statement that it read the vendor pages. The sentence in the plan says the reviewers did not check them. No reviewer has.
- "Role" overload: confirmed. Core concepts define a role as an agent configuration. G8 uses the word for human permissions.

Not checked: the claims about seat subscriptions and vendor terms in section 2. The validator marks them as unverified too.

### Open-source competitors: check of section 5

The validator named candidates without verifying them. A web search on Dec 8, 2026 found three. They are described by third-party summaries and the npm page, not by the projects' own repositories. Check each before relying on it.

| Project | What it is | Why it matters to this plan |
| --- | --- | --- |
| [Vibe Kanban](https://github.com/BloopAI/vibe-kanban) | Open-source board for running coding agents, Apache-2.0, by Bloop AI. Started with `npx vibe-kanban`. An issue becomes a workspace on a git worktree, the agent works on a branch, the diff streams back. Ten or more agents including Claude Code and Codex. Has its own MCP server. Team features arrived in February 2026 ([announcement](https://www.vibekanban.com/blog/introducing-vibe-kanban-cloud)). | It already delivers the PRD's hypothesis 1 and much of B4, B5 and B6. On April 10, 2026 Bloop announced it was closing: most users sat on the free tier and it found no business model. The project continues as community-maintained, with its last listed release v0.1.44 on April 24, 2026 ([summary](https://repodispatch.online/en/dispatches/121-bloopai-vibe-kanban/), which counts nearly 28,000 stars). The npm page listed 0.1.48 on Nov 29, 2026 ([npm](https://www.npmjs.com/package/vibe-kanban)). |
| [It's a Plan](https://github.com/croffasia/itsaplan) | Self-hosted issue tracker in the style of Linear, AGPL-3.0 with a paid Pro edition and a contributor agreement. Agents are team members with roles. External agents run on the developer's machine through a runner that calls Claude Code, Codex, Copilot CLI or opencode. Has an MCP server and a REST API. Pre-1.0. | It combines the tracker and the agent layer, the two products this plan says not to build at once. It published twelve security advisories in October 2026 ([review](https://blog.uptime.bet/itsaplan-self-hosted-project-management-docker/), [review](https://hysenlabs.com/projects/croffasia-itsaplan)). |
| [Multica](https://github.com/multica-ai/multica) | Source-available workspace that assigns issues to coding agents on runtimes the team controls, with a run log and review gates. Self-hosted with Docker Compose. | Closest to the attach-first slice. Its licence is not classed by the directory that lists it, so read the `LICENSE` file ([summary](https://pyshine.com/Multica-Managed-Agents-Platform/)). |

Two consequences:

- Hypothesis 1 (several runtimes on the team's own compute) is not a differentiator on its own. None of the three summaries describes the PRD's hypothesis 2: stages that require evidence before work can advance.
- Vibe Kanban's closure is the clearest data point so far on sustainability for a free, open-source product in this category. The plan's maintenance-capacity risk applies from day one.
