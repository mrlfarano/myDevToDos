# Discussion of docs/phases.md

Dec 8, 2026 · Reviewer: `codex_2/gpt-6.2-astra` (reasoning effort high), the third reviewer. It read the four documents in full, opened the pages listed below and modified nothing. Sections 1 to 8 are its output, unchanged apart from link paths. The facilitator's checks follow at the end.

Line numbers in this file and in `docs/phases-validation.md` refer to Draft v0.1 of `docs/phases.md`, kept as `docs/archive/phases-v0.1.md`.

Read [docs/phases.md](docs/phases.md:3), [docs/PRD.md](docs/PRD.md:3), [docs/phases-validation.md](docs/phases-validation.md:1) and [docs/plan-validation.md](docs/plan-validation.md:1) in full. Plan status: "Dec 8, 2026 · Draft v0.1 · validated once. Findings and the facilitator's checks are in `docs/phases-validation.md`. Not yet revised."

**External pages opened**

- Claude Code — [S1 Headless](https://code.claude.com/docs/en/headless), [S2 Hooks](https://code.claude.com/docs/en/hooks), [S3 Sandboxing](https://code.claude.com/docs/en/sandboxing), [S4 Skills](https://code.claude.com/docs/en/skills), [CLI reference](https://code.claude.com/docs/en/cli-reference), [SDK cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking).
- Codex — [S5 Non-interactive mode](https://developers.openai.com/codex/noninteractive), [S6 Hooks](https://developers.openai.com/codex/hooks), [S8 Skills](https://developers.openai.com/codex/skills).
- GitHub — [S14 Status checks](https://docs.github.com/en/pull-requests/reference/status-checks), [Protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches), [REST best practices](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api), [REST rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api).

## 1. Research verdict

All seven findings could be checked against the documentation. The verdicts below concern documented behavior. The pinned-runner experiments remain outstanding.

| Finding | Verdict and consequence |
|---|---|
| **1. Bare-mode skills** | **Confirmed.** S1 says Claude "doesn't get the list of available skills, including skills from an `--add-dir` folder." Bare mode skips project skill discovery. An explicitly added directory can supply skills, but T4.8's file-hash test proves neither discovery nor invocation. S1 also explicitly says hooks supplied through `--settings`, plugin hooks and SDK hook callbacks do not run in bare mode. On that point R0.1 line 256 is right and the facilitator's uncertainty at line 196 is resolved. [S1](https://code.claude.com/docs/en/headless) |
| **2. Cost on resume** | **Confirmed.** S1 says "the run reports the conversation's whole total". T1.6/T4.3 should retain the raw estimate and charge only newly observed spend, once per session segment. **The validator's budget formula at line 167 is wrong.** For `--max-budget-usd`, "totals restored from earlier runs don't count toward it." If $0.70 has been spent against $1, the next invocation gets at most $0.30. The CLI also documents possible overshoot. [S1](https://code.claude.com/docs/en/headless) · [CLI cap](https://code.claude.com/docs/en/cli-reference) · [Reset and crash accounting](https://code.claude.com/docs/en/agent-sdk/cost-tracking) |
| **3. Claude hook failure** | **Corrected.** S2 says "when a hook fails or times out, Claude Code still carries out the action." On the proposed Linux runner, command and HTTP handlers need `onFailure: "block"` from v2.1.295, MCP-tool handlers from v2.1.328. Exit-code rules concern command handlers. R0.3 already asks the failure question. T4.6 omits the Claude answer. Separately, S4 says "`PreToolUse` hooks don't fire for injected commands that run as the skill loads." Test `PreSkillShellCommand`. `disableSkillShellExecution` exempts bundled and managed skills. [S2](https://code.claude.com/docs/en/hooks) · [S4](https://code.claude.com/docs/en/skills) |
| **4. Codex approvals** | **Corrected.** For `PermissionRequest`, "It doesn't run for commands that don't need approval." The trigger is an actual runtime approval request. MCP tool names are supported matchers, so the validator's categorical MCP example is too broad. `PreToolUse` returning `ask` marks the hook failed and continues the call. T4.13 line 969 cannot promise arbitrary per-tool holds through either mechanism. [S6](https://developers.openai.com/codex/hooks) |
| **5. Nested bubblewrap** | **Confirmed for Claude.** In an unprivileged container, "bubblewrap can't mount a fresh `/proc` filesystem". The documented workaround exposes process information through the container's existing `/proc`. T3.2 line 705 should cite the known failure and test the actual runner image. S3 establishes no corresponding result for Codex. [S3](https://code.claude.com/docs/en/sandboxing) |
| **6. Sandbox coverage** | **Corrected.** S3 says "The sandbox wraps shell commands." Bash, PowerShell, Monitor and their children are covered. Both `WebFetch` and `WebSearch`, like Read/Edit/Write, follow tool permission rules. Hooks, local MCP servers, LSP servers and helpers run with the launching user's access. Default shell reads can reach credentials. A sandboxed client ignoring proxy variables normally has no direct network route. T1.11's single `curl` test cannot establish whole-run confinement. [S3](https://code.claude.com/docs/en/sandboxing) |
| **7. Check conclusions** | **Confirmed for `neutral`.** S14 says "This is treated as a success for dependent checks in GitHub Actions." Branch protection separately accepts successful, skipped and neutral checks. `stale` records expiry and is outside that accepted set. Preserve each raw conclusion in T5.6. Default T5.1 to requiring explicit `success` from the intended producer. [S14](https://docs.github.com/en/pull-requests/reference/status-checks) · [Protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) |

**Four validator proposals**

- **(a) Three read-only masks — wrong as specified.** Non-bare Claude discovers project and user configuration, including `CLAUDE.md`. An empty `.claude/` hides T4.8's pinned skills and prevents writing them there afterward. A linked worktree missing `.claude/skills` can fall back to the main checkout. `.mcp.json` needs a valid file if supplied. Codex loads project config/MCP only for trusted projects, including in writable mode. `--ignore-user-config` and `--ignore-rules` have separate, narrow meanings. Masking `.codex/` misses `.agents/skills`. Prepare validated settings and pinned skills *before* mounting them read-only in an isolated worktree with a clean home. Test actual skill activation and absence of unbound skills. Keep bare mode available for jobs requiring neither hooks nor implicit skills. [S1](https://code.claude.com/docs/en/headless) · [S4](https://code.claude.com/docs/en/skills) · [S5](https://developers.openai.com/codex/noninteractive) · [S8](https://developers.openai.com/codex/skills)
- **(b) Long-polling `PreToolUse` — reject as the approval boundary.** Both runtimes default synchronous command hooks to **600 seconds**, configurable. Claude documents continuation on failure unless configured to block. Codex explicitly says a timeout can let the tool run. The proposed 60-second handoff supplies no guarantee if the hook dies first. It also occupies compute during the wait. For protected actions, persist the request at the gateway or another trusted executor, release the runner, then authorize the exact action once. Exclude built-in paths lacking equivalent enforcement from the approval promise. [S2](https://code.claude.com/docs/en/hooks) · [S6](https://developers.openai.com/codex/hooks)
- **(c) Conditional polling — confirmed with limits.** A conditional GET returning `304` is free of **primary** quota when correctly authenticated with an `Authorization` header. Installation REST limits start at 5,000/hour. Outside Enterprise Cloud, each repository above 20 and each organization user above 20 adds 50/hour, capped at 12,500. Enterprise Cloud organization installations get 15,000/hour. Changed responses, pagination and secondary limits matter. GitHub prefers webhooks and instructs pollers to honor `x-poll-interval`. R0.8 should measure catch-up under load before promising 15–30 seconds or a 15-minute install. [REST best practices](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api) · [REST limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)
- **(d) Web tools — confirmed outside the shell sandbox.** S3 explicitly names both. `allowedDomains` governs sandboxed command traffic. A WebFetch permission rule can also supply a domain to that allowlist, which explains the easily confused terminology. Test web-tool permissions separately and disable hosted tools when the stage cannot govern them. [S3](https://code.claude.com/docs/en/sandboxing)

## 2. Where each reviewer is right

The author correctly followed the release order and put the alternative in §5. The PRD assigns F1–F3 to MVP and F4 to v1. The validator correctly identifies a business consequence of that order and a separate execution defect: PH1 promises daily pipeline runs, but no PH1 task starts one on stage entry. I disagree with making all nine PH0 reports prerequisites for private implementation. I also disagree with deleting accessibility work, assuming a fixed concurrency target of 25, or treating 24–38 engineer-weeks as a recalculated MVP estimate. Those choices need an amended scope and fresh sizing. [PRD release plan](docs/PRD.md:345) · [PH1 exit](docs/phases.md:352) · [Validator's proposed cuts](docs/phases-validation.md:156)

## 3. D-3 — attach to GitHub Issues first

Make GitHub authoritative for issue identity, title, body and PR lifecycle. Make myDevToDos authoritative for criterion IDs, runs, stage policy, evidence and approvals. Closing an issue manually must never manufacture a passed gate. R0.10 should test this mapping and document exceptions within two days. The owner should record the choice because A1–A4 and the v1 migration target change.

| Choice | Task cost |
|---|---|
| **Attach-first** | Rewrite T1.2 as an issue projection plus local run ledger, T1.3 as an accessible run queue, and T2.5/T2.6 around GitHub identities and stable local criteria. Bring the issue-reading and reconciliation parts of T9.4/T5.4 forward. Specify field ownership in T5.5. Defer T2.1–T2.3 board breadth. Keep keyboard access from T2.4 for every screen shipped. |
| **Standalone** | Keep T1.2–T1.4 and T2.1–T2.6, plus T2.11's board benchmark. T9.3/T9.4 remain migration work. This buys independent editing, offline behavior and a portable tracker, at the cost of building and operating a second work-item system before testing demand for it. |

The author already anticipated rewriting five PH2 tasks. A GitHub-authoritative work item needs its own requirement. A8 promises two-way *migration*. [PH2 entry](docs/phases.md:523) · [Earlier validation](docs/plan-validation.md:22)

## 4. An eight-week gate experiment

Budget **80 engineer-days for two engineers**. A third can bring Codex forward and expand replay coverage. This is a prototype estimate conditional on one repository, one fixed pipeline and existing GitHub review UI.

| Calendar | Deliverable |
|---|---|
| **Week 1** | Close D-1–D-4 for the experiment, land T0.2's license, run a reduced T0.5 hands-on teardown including the DIY baseline, and settle the issue mapping. Start T0.6 and partner recruitment. |
| **Weeks 2–3** | One engineer delivers the narrow T0.3/T0.4 service and CI, issue intake and maintainer dispatch. The other delivers T1.5–T1.8 on one disposable Linux runner, including isolation, credential separation and cancellation. Begin T1.12 corpus selection alongside implementation. |
| **Weeks 4–5** | Implement current-head CI evidence, an independent read-only reviewer, a required GitHub check and a minimal evidence view. Run the first paired defective and clean cases privately. Demonstrate a failed transition and invalidation after a new push. |
| **Week 6** | Repeat the same gate cases with a narrow T3.4 Codex adapter if capacity permits. Complete T1.11 and D-11 before public operation. A one-runtime result answers only the Claude hypothesis. |
| **Weeks 7–8** | Run T1.13 for two consecutive public weeks and T5.11 against the DIY baseline. Record all attempted items, including blocks, false rejections, time to human decision and cost. Ask maintainers whether they delegated work they previously retained. |

Use these prototype task definitions. Full PH2, generalized policy/MCP, Slack, configurable retries, takeover, installation wizard and broader connectors wait.

| Task · size | Outcome, scope and requirements | Dependencies, acceptance, research and main risk |
|---|---|---|
| **T1.14 · Issue dispatch · S** | One maintainer-authorized stage entry starts one run. B1, narrow T3.10. | T1.4/T1.5/T1.11 and R0.10. Replay the same entry twice and observe one run. An unauthorized entry starts zero. Risk is a changed issue after authorization. |
| **T1.15 · Verify transition · M** | Fixed CI-plus-verdict gate, evidence links and required check. F1–F3 slices from T5.1–T5.3/T5.4/T5.6. Prototype has no override. | T1.8, R0.8 and T1.16. Missing evidence blocks Review. Passing evidence enables it. A new head invalidates it. Risk is accepting a same-named check from another producer. |
| **T1.16 · Independent verdict · M** | Fixed handoff of issue criteria and candidate SHA to a separate read-only reviewer session. B8/F4 slices from T7.2/T7.4. | T1.6/T1.7, tested isolation. Only the reviewer identity can submit its verdict for that SHA. Replay measures correlated errors. |

## 5. Research gates and time boxes

**Before product code**, honor the PRD's hands-on landscape check and T0.2's license condition. No R0 task must finish before *all* code. Research prototypes themselves require code. R0.6 gates the durable-storage decision, R0.10 gates the item schema, and runtime safety gates public use. [PRD §Landscape](docs/PRD.md:65) · [PH0 exit](docs/phases.md:157)

| Research | Revision |
|---|---|
| **R0.1/R0.2** | Two days **each** for one pinned launch profile, positive and negative controls, hook failure and event capture. Move cross-machine resume to R0.9 and cost semantics to R0.7. Run alongside service work. |
| **R0.3/R0.11** | One day to compile the matrix after runtime tests. Give R0.11 two days on the target Linux image to test credentials, filesystem and network independently. Record lost controls for each configuration before public use. |
| **R0.4/R0.5** | Three days for the 18 skill cases is reasonable for activation and script behavior. It cannot establish equivalent quality. Two days for MCP wire captures and separate credentials is reasonable. Schedule before T4.8 and T4.9 respectively. |
| **R0.6/R0.7** | Three days for a desk comparison and one crash-tested orchestration candidate. One day for API-key billing samples, resume deltas and cap behavior. Leave subscription authorization open when vendor terms are inconclusive. |
| **R0.8/R0.10** | Use two days each. R0.8 demonstrates private-network setup, check publication and polling recovery. R0.10 round-trips criterion reorder, rename and direct issue close. Share one test installation. |
| **R0.9/R8.2** | Give takeover two days across two machines, with dirty state and changed paths. Half a day at T8.10 is enough to pin semantic conventions and export a sample to a collector. |
| **R1.1 · Evidence provenance · research · S (2 days)** | Can each verdict be tied to its producer, candidate, criteria and policy revision? After R0.8, deliver a fixture showing that delayed results and changed criteria cannot authorize an old transition. An unresolved case blocks T1.15. |

## 6. The ten weakest tasks

| Task | Judgment |
|---|---|
| **T9.13** | Split by connector. The proposed rewrite leaves two integrations in one estimate and assumes their tool names. Require a real scoped read and revoked-access test per provider. Delimiters do not establish authorization. |
| **T3.2** | Accept the isolation/egress split. Rewrite T3.2a's dependency on T3.1/T1.11 so it can precede dogfood. `CODEX_API_KEY` is an environment variable. Prove repository code cannot obtain the runtime credential. For T3.2b, distinguish a proxy denial with a hostname from a network drop where none is observable. |
| **T4.6** | Split policy syntax from adapter and gateway enforcement. Generate acceptance cases from R0.3, including failure. |
| **T0.5** | Keep the five-day ceiling. Survey every named product, run one common gate scenario on each accessible product, then all five cases on DIY and the closest competitor. |
| **T6.1** | Split packaging/TLS from onboarding. Reuse T1.8's App flow and measure a human install in T6.9. |
| **T8.6** | Split change approval from replay. Pin the active policy revision when gates first ship. |
| **T8.1** | Promise recovery from the last acknowledged checkpoint. Specify the fate of unpublished changes after laptop loss. |
| **T9.6** | Require fixtures for rich text, custom workflow mapping and incremental updates. Apply the same specificity to T9.5/T9.7. |
| **T2.2** | **Fine as a deferred task.** Its scope already requires authoring a rule per field type. The acceptance test becomes executable against that deliverable. |
| **T0.7** | Split recruiting, data terms and baseline extraction. "20 candidates" does not mean 20 qualified partners. Define review-ready events and first-review exclusions before computing latency. |

The validator rewrote **two original tasks into three entries**. It missed R9.1's thirteen systems in three days and T6.9's recurring partner operations sized as two days. [Validator rewrites](docs/phases-validation.md:68) · [R9.1](docs/phases.md:1520)

## 7. Ordered revision list

1. **Disputed — §5, D-3, PH1 exit.** Owner adopts or rejects GitHub-authoritative items and the eight-week gated prototype. Record the decision before reprioritizing A1–A4, B8 and F4.
2. **Agreed — T5.1–T5.3, T5.6.** Publish `mydevtodos/gates`. Specify the source and conclusion required for each check and show missing evidence on the item.
3. **New — R1.1, T1.14–T1.16.** Add the prototype tasks above. Route every transition entry point through the same decision and invalidate obsolete evidence.
4. **Agreed — R0.1–R0.3, T4.6/T4.13.** Publish per-runtime enforcement and failure behavior. Promise approvals only on paths that can withhold the action through timeout.
5. **New — T1.6/T4.3/T4.4.** Deduplicate cumulative cost observations, reserve shared budget atomically, pass remaining allowance on resume, and test crash, reset and concurrent starts.
6. **Disputed — T1.11/T3.2, D-11.** Owner approves the supported public-runner profile after isolation and egress tests. Move both controls before public dogfood.
7. **Agreed — T1.12/T5.11.** Keep replay alongside live evaluation. Add candidate revisions, clean controls, blinded verdicts and paired DIY results.
8. **New — §2/§4.** Regenerate dependencies and estimates. Define labels and reference hardware early, bootstrap the first MCP tool in T3.9, and start mandatory self-dogfood after first usable release. Assign retention, upstream static secrets and a measured concurrency target to explicit tasks.
9. **Disputed — §5, PH6 exit.** Owner sets partner volume, defect catches and tolerable false rejections before seeing results. Record how changed scope affects each P0 requirement.

## 8. What both reviews missed

**The benchmark lacks its test input.** T1.12 stores the base commit, issue and known defect. Its loader checks out the base. T5.11 needs the *defective candidate* and ten clean controls. Store base and candidate SHAs, keep subsequent fixes and defect labels hidden from Verify, and score whether the reviewer identified the known defect. An unrelated rejection earns no catch. [T1.12](docs/phases.md:495) · [T5.11](docs/phases.md:1117)

**The first owner and the first verdict both need a trust anchor.** T1.1 gives ownership to whoever signs in first. Bind initial ownership to an installer-held credential or preselected GitHub identity. T5.2 records who attached evidence, but T5.1 accepts a check by name and evidence by type. Bind the decision to the expected producer, head SHA, criteria revision and policy revision. Then test the decisive case: an old passing result arrives after a new push while somebody tries to advance the item. The item must stay in Verify. [T1.1](docs/phases.md:358) · [T5.1](docs/phases.md:1004)

## Facilitator's checks (Dec 8, 2026)

**Hooks in bare mode.** Confirmed on S1, and it corrects my own earlier check in `docs/phases-validation.md`. S1 says: "Hooks still don't run in bare mode when you pass them with `--settings`, or in the hooks/hooks.json or hooks manifest key of a plugin you load with a flag. Agent SDK hook callbacks don't run either. Don't use bare mode for a run that needs these hooks." The author's statement at `R0.1` (line 256) was right. I had only searched one passage.

**Budget cap on resume.** Confirmed on the CLI reference page: "When you return to a conversation with `--continue` or `--resume`, totals restored from earlier runs don't count toward it." The same entry says "Spend can pass the cap, so leave headroom", with cap enforcement from v2.1.217. The validator's formula in section F.4 of `docs/phases-validation.md` is therefore wrong: `--max-budget-usd` takes the remaining allowance, not the session total plus the remainder.

**Codex hook timeout.** Confirmed on S6: "If `timeout` is omitted, Codex uses `600` seconds for most hooks", and "A `PreToolUse` error, timeout, or malformed response can let the tool run."

**Claude Code hook timeout.** Partly checked. S2 gives "the 600-second default timeout" in a passage about another event. I did not find the `PreToolUse` default in the passages I opened. `R0.3` should confirm it.

**GitHub limits.** Confirmed on the rate-limits page: installations have "a minimum rate limit of 5,000 requests per hour", 15,000 on GitHub Enterprise Cloud, "another 50 requests per hour for each repository" above 20 and for each user above 20, and "cannot increase beyond 12,500 requests per hour". The rule that a `304` response is free of the primary limit is on the best-practices page, which I did not open.

**Required checks.** Confirmed on the protected-branches page: "Required status checks must have a `successful`, `skipped`, or `neutral` status".

**Sizes from the document.** `R9.1` is sized `M (3 days)` for the APIs behind thirteen later tasks. `T6.9` is sized `S` for design-partner onboarding and alpha operations. Both headings match the reviewer's point.

**Not checked:** the details of proposal (a) (the worktree fallback for skills, `.agents/skills`, the meaning of `--ignore-user-config`), the exemptions of `disableSkillShellExecution`, and MCP tool names as `PermissionRequest` matchers. Each belongs in `R0.1`, `R0.2` or `R0.4`.

**Judgments, not measurements:** 80 engineer-days for the eight-week experiment, the statement that a one-runtime result answers only the Claude hypothesis, and the recommendation to attach to GitHub Issues first.
