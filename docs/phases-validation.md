# Validation of docs/phases.md

Dec 8, 2026 · Validator: `cursor/gemini-4-argon`, an independent reviewer that read the four documents in full, opened all seventeen external pages listed in `docs/phases.md` and modified nothing. Sections A to G are its output, unchanged apart from link paths and slightly longer than the requested length. The facilitator's checks follow at the end. Line numbers refer to Draft v0.1 of `docs/phases.md`, kept as `docs/archive/phases-v0.1.md`. Where a later check corrected this file, the correction is noted in place.

Files read in full: [docs/phases.md](docs/phases.md) (`Dec 8, 2026 · Draft v0.1 · not yet validated`), [docs/PRD.md](docs/PRD.md), [docs/plan-validation.md](docs/plan-validation.md), and [docs/plan.md](docs/plan.md).

External pages opened on 2026-12-08 (all 17 sources in [docs/phases.md:16-34](docs/phases.md:16-34)):
- S1: [Claude Code: run programmatically (headless)](https://code.claude.com/docs/en/headless)
- S2: [Claude Code: hooks reference](https://code.claude.com/docs/en/hooks)
- S3: [Claude Code: sandboxing](https://code.claude.com/docs/en/sandboxing)
- S4: [Claude Code: skills](https://code.claude.com/docs/en/skills)
- S5: [Codex: non-interactive mode](https://developers.openai.com/codex/noninteractive)
- S6: [Codex: hooks](https://developers.openai.com/codex/hooks)
- S7: [Codex: sandbox](https://developers.openai.com/codex/concepts/sandboxing)
- S8: [Codex: build skills](https://developers.openai.com/codex/skills)
- S9: [Agent Skills specification](https://agentskills.io/specification)
- S10: [MCP specification, latest](https://modelcontextprotocol.io/specification/latest)
- S11: [MCP versioning](https://modelcontextprotocol.io/specification/versioning)
- S12: [MCP authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization)
- S13: [GitHub REST: check runs](https://docs.github.com/en/rest/checks/runs)
- S14: [GitHub: about status checks](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/about-status-checks)
- S15: [GitHub REST: commit statuses](https://docs.github.com/en/rest/commits/statuses)
- S16: [GitHub: register an app from a manifest](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest)
- S17: [Slack: Socket Mode](https://docs.slack.dev/apis/events-api/using-socket-mode)

## A. Verdict

**Usable with specific changes.** The mechanics of [docs/phases.md](docs/phases.md) are unusually disciplined: every P0 and P1 requirement traces to tasks, the six PRD gaps from [docs/plan-validation.md](docs/plan-validation.md) are explicitly plugged (`T1.1`, `T2.10`, `T4.3`, `T5.7`, `T5.8`, `T6.4`–`T6.5`), and the PH0 research spikes ask the right architectural questions. Keep the PH0 research structure, the terminology split between `agent role` and `member permission` ([docs/phases.md:44](docs/phases.md:44)), the adapter contract harness (`T0.4`, `T3.5`), and the offline gate replay corpus (`T1.12`, `T5.11`). However, four flaws prevent executing this plan as written: (1) several `Verified` runtime claims misread the vendor docs on `--bare` skill loading, Claude Code hook failure modes, cumulative `total_cost_usd` on `--resume`, and Codex `PermissionRequest` coverage; (2) `T0.1` closes decision `D-3` (standalone tracker vs. attach-first) with no research task behind it, leaving PH1 and PH2 built on a coin flip; (3) the phase order delays evidence gates (`PH5`) and independent verification (`PH7`) behind 25–42 engineer-weeks of tracker, GraphQL, offline sync, and MCP gateway plumbing, so PH1 dogfooding never tests the product's main bet; and (4) `T1.11` relies on Claude Code's OS sandbox for PH1 public dogfooding before container isolation (`T3.2`) exists, even though S3 documents that `WebFetch`, MCP servers, and default filesystem reads (`~/.ssh`, `~/.aws`) bypass that sandbox.

## B. Traceability Audit

Checked mechanically against [docs/PRD.md:142-276](docs/PRD.md:142) and [docs/phases.md:148-1634](docs/phases.md:148):

1. **Requirements from A1 to G10 with no task:**
   - **All 9 P2 requirements** have no task in Section 3 (explicitly deferred to v2 at [docs/phases.md:61](docs/phases.md:61)): `A9`, `B13`, `C7`, `D7`, `E7`, `E8`, `F6`, `F7`, `G10`.
   - **Partial P0 omission in `D2` ([docs/PRD.md:188](docs/PRD.md:188)):** `D2` requires the MCP gateway to handle "managed OAuth **and secrets**" for upstream servers. `T4.11` ([docs/phases.md:942](docs/phases.md:942)) covers routing and per-run gateway credentials, and `T4.12` ([docs/phases.md:954](docs/phases.md:954)) covers upstream OAuth, but neither task covers encrypted storage and injection of static API keys/secrets for non-OAuth upstream MCP servers.
   - **Non-functional requirements ([docs/PRD.md:271-272](docs/PRD.md:271)) with no task:** "Data retention controls" (Compliance) is explicitly excluded in `T4.5` ([docs/phases.md:869](docs/phases.md:869), "Out: retention controls (later)") and only appears for tool-call logs in `T8.8` ([docs/phases.md:1478](docs/phases.md:1478)). "500 concurrent runs per workspace at v1. Horizontal scaling of runners" (Scale) has no task at all.

2. **Tasks mapping to no requirement and not marked `enabler` or `PRD gap`:**
   - **`T3.3` ([docs/phases.md:708](docs/phases.md:708)):** Header is `#### T3.3 · Durable run orchestration · M`—the only non-requirement `T` task whose heading omits `· enabler` or `· PRD gap` (though its `Requirements` bullet at line 712 calls it an enabler).
   - **Research tasks `R0.1`–`R0.9` ([docs/phases.md:252-340](docs/phases.md:252)) and `R9.1` ([docs/phases.md:1520](docs/phases.md:1520)):** Tagged `· research ·` with no `Requirements` line and not listed in Section 2's traceability table (unlike `R5.1` on line 108 and `R8.1` on line 81).

3. **Dependencies pointing to a later phase or forming a same-phase loop:**
   - No explicit `Depends on` field points to a later phase or forms a direct cycle, but **four hidden cross-phase or circular dependencies exist in task text**:
     - **`T0.2` ([docs/phases.md:178](docs/phases.md:178)) → `T1.11` (PH1):** `T0.2` (PH0) requires creating "the issue labels the dogfood uses (T1.11)", which are defined in PH1.
     - **`T1.3` ([docs/phases.md:394](docs/phases.md:394)) → `T2.11` (PH2):** `T1.3` Acceptance 3 in PH1 requires benchmarking on "the reference machine named in T2.11" (PH2).
     - **`T3.9` ([docs/phases.md:788](docs/phases.md:788)) ↔ `T4.9` ([docs/phases.md:922](docs/phases.md:922)):** `T3.9` (PH3) requires an agent to call a myDevToDos MCP tool before the myDevToDos MCP server (`T4.9`, PH4) exists; line 788 says to "build it as the first tool of that server", while `T4.9` depends on `T3.9`.
     - **Definition of Done #4 ([docs/phases.md:1645](docs/phases.md:1645)):** Requires all work "From PH1 on" to go through myDevToDos and carry evidence on the PR—a bootstrap cycle inside PH1 (before `T1.1`–`T1.10` exist) and a forward dependency on `T5.2` (PH5 evidence model).

4. **P0 requirements whose first task lands later than the PRD's release phase:**
   - **`B1` ([docs/PRD.md:157, 350](docs/PRD.md:157)):** Release 0 (Prototype) requires "one pipeline" moving items into a Claude Code run (`PH1` exit criterion 2, [docs/phases.md:355](docs/phases.md:355)). `T1.4` ([docs/phases.md:400](docs/phases.md:400)) parses `mydevtodos.yaml`, but the actual logic to assign an item or auto-start a run on stage entry (`B1`) is not built until **`T3.10` in PH3** ([docs/phases.md:792](docs/phases.md:792), Release 1). PH1 cannot execute its own dogfood without part of `T3.10`.

## C. Task-Definition Quality

### Ten Weakest Tasks

1. **`T9.13` · Design and docs as context sources ([docs/phases.md:1598](docs/phases.md:1598)):** Bundles four distinct third-party integrations (Figma, Notion, Confluence, Google Drive) with different auth and API models into one `M` (3–5 day) task.
2. **`T3.2` · Run isolation: container, secrets and egress ([docs/phases.md:696](docs/phases.md:696)):** Packs container lifecycle, worktree mounts, secret injection, a per-role egress allowlist proxy, and an embedded 1-day research spike on nested bubblewrap into a single `M` task.
3. **`T4.6` · Tool permissions per agent role and stage ([docs/phases.md:878](docs/phases.md:878)):** Compiles one policy syntax into three incompatible targets (Claude Code settings/hooks, Codex hooks/sandbox rules, and MCP gateway rules) in one week, while its acceptance criteria test only `Bash(git push*)` and one MCP deny.
4. **`T0.5` · Competitive teardown ([docs/phases.md:214](docs/phases.md:214)):** Expects hands-on trials of 5 real tasks across 6 products (30 end-to-end runs across self-hosted runners, commercial trials, and open-source installs) plus verifying all PRD landscape claims in 5 days (`M`).
5. **`T6.1` · One-command self-hosted install ([docs/phases.md:1144](docs/phases.md:1144)):** Combines Docker Compose packaging, automated TLS provisioning, a first-run setup wizard, GitHub App manifest handshake, and a firewall-safe webhook fallback into one `M` task.
6. **`T8.6` · Skill and workflow changes: review, diff and dry run ([docs/phases.md:1455](docs/phases.md:1455)):** Combines a custom change-request UI/workflow, multi-item sandboxed dry-run replay, side-by-side result comparison, and in-flight pipeline version pinning in one `M` task.
7. **`T8.1` · Local machine runner ([docs/phases.md:1410](docs/phases.md:1410)):** Requires detecting laptop sleep mid-turn, pausing an uncheckpointed local CLI process, and migrating the run to another runner ([docs/phases.md:1415](docs/phases.md:1415)) with no design for how dirty uncommitted working-tree state transfers while a laptop is asleep.
8. **`T9.6` · Jira importer and sync ([docs/phases.md:1560](docs/phases.md:1560)):** Defined in three lines ("As T9.4, for Jira"), ignoring Jira's ADF rich-text format, custom status workflows, and webhook registration differences.
9. **`T2.2` · Offline edits and conflict handling ([docs/phases.md:543](docs/phases.md:543)):** Acceptance criterion 1 ("follows the documented rule") is untestable until the conflict resolution rule per field type (checklist order, stage transitions, dependencies) is actually specified.
10. **`T0.7` · Design-partner pipeline, data terms and baselines ([docs/phases.md:241](docs/phases.md:241)):** Mixes legal drafting, sales prospecting (20 qualified teams), and building a GitHub analytics script into a 2-day (`S`) task.

### Rewrites of the Three Worst Tasks

```markdown
#### T3.2a · Run container isolation and secret mount · M

- **Outcome.** Each run executes inside an ephemeral rootless container with only its git worktree bind-mounted read-write, a read-only root filesystem, dropped Linux capabilities (`--cap-drop=ALL`), and agent-role secrets passed only to the runtime process via an in-memory file descriptor (`--settings` or `CODEX_API_KEY`), never written to disk or exported to child build environments.
- **Scope.** In: container lifecycle on the runner, worktree mount, tmpfs scratch, secret injection, disabling nested bubblewrap (`enableWeakerNestedSandbox` not needed when the container is the OS boundary). Out: network egress proxy and domain allowlist (`T3.2b`).
- **Requirements.** B4 (workspace and secrets).
- **Depends on.** T1.7, T1.11, T3.1, R0.1, R0.2.
- **Acceptance.**
  1. Given a run container, when a tool executes `ls /` and `mount`, then no host path outside the worktree and `/tmp` is writable, and no other run's worktree is visible.
  2. Given a secret granted to agent role A, when a test script inside the repository runs `env` and scans `/proc/self/environ`, then neither agent role A's model key nor agent role B's secrets appear.
  3. When a run finishes or crashes, `docker ps -a` shows its container removed within 5 seconds.
- **Research.** Verified [S3, S5] that unprivileged containers block bubblewrap's `/proc` mount [S3] and that `CODEX_API_KEY` should not be set at job scope [S5].
- **Main risk.** Repository tests that require Docker-in-Docker. Document that container-building tests require a dedicated runner label.

#### T3.2b · Per-run egress proxy and domain allowlist · M

- **Outcome.** Each run container attaches to an isolated internal bridge network with no default gateway; all outbound traffic must traverse a host-side HTTP/CONNECT proxy that enforces the agent role's domain allowlist, blocks private/loopback/link-local IPs (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`), and logs every allowed and denied host to the run record.
- **Scope.** In: isolated Docker network, proxy sidecar, domain allowlist matching per run, private-IP resolution blocking, audit events for blocked connections. Out: TLS MITM inspection.
- **Requirements.** B4 (network policy), D3 (hard egress boundary).
- **Depends on.** T3.2a, R0.3.
- **Acceptance.**
  1. Given a run with allowlist `["api.anthropic.com", "github.com"]`, when a process inside the container runs `curl https://example.com` or `curl --noproxy '*' https://example.com`, then both fail within 3 seconds and the run log records a blocked-egress event naming `example.com`.
  2. Given a hostname on the allowlist that resolves to `127.0.0.1` or `169.254.169.254`, when a process connects to it, then the proxy refuses the connection with HTTP 403.
- **Research.** Verified [S3] that proxy-variable-only sandboxes fail against `--noproxy` unless the network namespace itself has no direct route out.
- **Main risk.** Non-HTTP protocols (such as `git` over SSH on port 22). Require HTTPS git remotes using the GitHub App installation token (`T1.8`).

#### T9.13 · Read-only context connectors via MCP (Notion and Confluence first) · M

- **Outcome.** Work items can attach canonical links to Notion pages and Confluence pages; during a run whose stage grants the corresponding read tool, the agent fetches the page content as Markdown through the MCP gateway (`T4.11`) with size capping (32 KB per document) and prompt-injection delimiters.
- **Scope.** In: URL recognition on work items, pre-configured read-only MCP server definitions for Notion and Confluence routed through the gateway, 32 KB truncation, audit logging of fetched document IDs. Out: Figma and Google Drive (split to `T9.13b`), write tools (`A9`, P2).
- **Requirements.** E6 (part).
- **Depends on.** R9.1, T4.11, T8.7.
- **Acceptance.**
  1. Given an item linking a Notion page and a Confluence page, when a run with `mcp__notion__read_page` and `mcp__confluence__get_page` granted calls both tools, then it receives Markdown content capped at 32 KB and the audit log records both document IDs.
  2. Given a stage that does not grant `mcp__notion__read_page`, when the run calls it, then the gateway returns a permission denial and makes no upstream request.
- **Research.** Assumed → R9.1.
- **Main risk.** Prompt injection inside external docs. Wrap returned text in untrusted-content tags and strip HTML/script blocks at the gateway.
```

## D. Research Audit

All 17 external pages (`S1`–`S17`) were opened and checked against the claims in [docs/phases.md](docs/phases.md).

### Unsupported, Out-of-Date, or Overstated Claims

1. **`R0.1` ([docs/phases.md:255](docs/phases.md:255)) and `T4.8` ([docs/phases.md:905](docs/phases.md:905)) — Skills in Claude Code `--bare` mode [S1]:** `R0.1` candidate (a) proposes running `claude -p --bare` while `T4.8` materializes skills into `.claude/skills/`. S1 explicitly states two things that break this: first, `--bare` skips `.claude/skills/` in the working directory and only reads `.claude/skills/` from directories passed via `--add-dir`; second, in `--bare` mode, *"Claude receives your prompts and the tool results without the system reminders Claude Code would add alongside them... and it doesn't get the list of available skills, including skills from an `--add-dir` folder."* Under `--bare`, implicit skill discovery does not work at all.
2. **`R0.1` ([docs/phases.md:256](docs/phases.md:256)), `T1.6` ([docs/phases.md:432](docs/phases.md:432)), `T4.3` ([docs/phases.md:847](docs/phases.md:847)), `T4.4` ([docs/phases.md:860](docs/phases.md:860)) — `total_cost_usd` on `--resume` [S1]:** These tasks treat `total_cost_usd` in the JSON result as the cost of that invocation. S1 states: *"When you continue an earlier conversation with `--continue` or `--resume`, the run reports the conversation's whole total, earlier runs' spend included."* Summing `total_cost_usd` across paused/resumed turns (`T3.7`, `T3.9`, `T4.13`) will multiply the reported cost and trigger false budget stops.
3. **`R0.1` ([docs/phases.md:254](docs/phases.md:254)), `R0.3` ([docs/phases.md:276](docs/phases.md:276)), `T4.6` ([docs/phases.md:888](docs/phases.md:888)) — Claim that only Codex hooks fail open [S2]:** The plan repeatedly states that Codex hooks fail open while treating Claude Code `PreToolUse` hooks as fail-closed. S2 states that in Claude Code, if a `PreToolUse` command, HTTP, or MCP hook exits with any code other than `0` or `2` or **times out**, it is a **non-blocking error and the tool call proceeds**, *unless* `"onFailure": "block"` is explicitly set on the hook handler. Furthermore, S2 and S4 state that `PreToolUse` **never fires** on shell commands injected via `` !`cmd` `` inside a `SKILL.md` file when the skill loads (those require a `PreSkillShellCommand` hook or `"disableSkillShellExecution": true`).
4. **`R0.2` ([docs/phases.md:266](docs/phases.md:266)) and `T4.13` ([docs/phases.md:969](docs/phases.md:969)) — Using Codex `PermissionRequest` hooks for `require-approval` tools [S6]:** `T4.13` relies on Codex's `PermissionRequest` hook to pause and ask an approver when a tool marked `require-approval` is called. S6 states that `PermissionRequest` *"runs when Codex is about to ask for approval, such as a shell escalation or managed-network approval... It doesn't run for commands that don't need approval"* (such as workspace-write commands or MCP calls). Worse, S6 states that in `PreToolUse`, returning `permissionDecision: "ask"` is *"parsed but not supported yet. Codex marks the hook run as failed, reports the error, and continues the tool call."* Thus `T4.13` as designed will fail open on Codex.
5. **`T3.2` ([docs/phases.md:704](docs/phases.md:704)) — Bubblewrap inside an unprivileged container marked "assumed" [S3]:** `T3.2` says whether bubblewrap works inside an unprivileged container is unverified. S3 (`Bubblewrap fails to start inside a container`) explicitly documents that it fails with `Can't mount proc on /newroot/proc: Operation not permitted` unless `enableWeakerNestedSandbox: true` is set, which S3 warns *"considerably weakens security"*.
6. **`T1.11` ([docs/phases.md:485, 490](docs/phases.md:485)) — Egress allowlist in PH1 via Claude Code's sandbox [S3]:** `T1.11` relies on `R0.1` (Claude Code's built-in sandbox) to enforce an egress allowlist during PH1 dogfooding before `T3.2` adds containers. S3 states that `allowedDomains` covers only `Bash`/`PowerShell`/`Monitor` commands that honor proxy env vars; built-in `WebFetch` and `WebSearch` tools, local MCP servers, and hooks run **outside** the sandbox, and default sandbox filesystem rules allow reading `~/.ssh` and `~/.aws/credentials` unless `blockReadsOutsideWorkingDirectories` or `denyRead` is configured.
7. **`T5.1` ([docs/phases.md:1012](docs/phases.md:1012)) — Non-blocking GitHub check conclusions [S14]:** `T5.1` Acceptance 2 handles only `skipped` jobs because GitHub treats them as passing required checks, but S14 also documents that `neutral` is *"treated as a success for dependent checks in GitHub Actions"* (`T5.6` line 1071 mentions `neutral` and `stale`, but `T5.1` omits them).

### Claims Stated as Fact That Are Neither `Verified` Nor `Assumed`

- **`T0.7` ([docs/phases.md:250](docs/phases.md:250)):** Marked `Research: None needed`, while asserting that "median time from 'ready for review' to first review" comes from standard pull request and review REST endpoints. In GitHub's REST API, the pull request object has `created_at`, not a `ready_for_review_at` timestamp; finding when a draft PR became ready requires querying issue timeline events (`ready_for_review`) or GraphQL `ReadyForReviewEvent`.
- **`T3.8` ([docs/phases.md:776](docs/phases.md:776)):** Marks resuming a Claude Code `.jsonl` transcript on **another machine** as `Verified [S1]`. S1 verifies `--resume /path/to/transcript.jsonl` only on the same machine; cross-machine portability when absolute workspace paths change is unverified (and `R0.1` line 256 treats it as unverified).
- **`T3.6` ([docs/phases.md:749, 752](docs/phases.md:749)):** Marked `Research: None needed`, while asserting how Codex `plan_update` items map to a structured plan view (S5 mentions the words "plan updates" once, with no schema).
- **`T8.1` ([docs/phases.md:1415-1416](docs/phases.md:1415)):** Marked `Verified [S3, S7]`, while claiming a laptop runner automatically pauses a run on OS sleep and migrates it to another runner—neither S3 nor S7 covers OS sleep hooks or dirty-worktree migration.

### Missing Research Tasks

- **`R0.10` · Standalone work graph vs. GitHub Issues attach-first spike · S (2 days):** *Question:* Can GitHub Issues (with sub-issues, tasklist item IDs, and labels) satisfy the P0 work-item and checklist requirements (`A2`, `A3`, `B1`, `F1`–`F3`) without building the PH2 standalone tracker first? Needed before `T0.1` can close `D-3` ([docs/phases.md:1670](docs/phases.md:1670)).
- **`R0.11` · Container vs. nested runtime sandboxing on Linux · S (1 day):** *Question:* When a run executes inside a rootless container with an external egress proxy (`T3.2`), does turning off the runtime's internal bubblewrap sandbox (`--sandbox danger-full-access` inside the container) sacrifice any control that `PreToolUse` hooks + container isolation do not already enforce? Moves the embedded spike out of `T3.2` ([docs/phases.md:704](docs/phases.md:704)) into PH0 so `T1.11` can use it.
- **`R8.2` · OpenTelemetry GenAI semantic conventions · S (0.5 days):** *Question:* How do run turns, tool calls, token counts, and costs map to current OpenTelemetry GenAI semantic conventions? Extracts the unnumbered assumption inside `T8.10` ([docs/phases.md:1501](docs/phases.md:1501)).

## E. Order and Scope

1. **Does the phase order serve the release plan and test the main bet early?**
   No. The product's main bet is differentiation hypothesis 2: *stages that require evidence before work advances, verified independently* ([docs/PRD.md:72](docs/PRD.md:72)). In [docs/phases.md](docs/phases.md), exit gates (`T5.1`–`T5.3`) and the replay benchmark (`T5.11`) do not arrive until **PH5** (after 25–42 engineer-weeks of work), and the independent reviewer (`F4`, `T7.4`), stage handoff (`B8`, `T7.2`), and retries (`B12`, `T7.3`) wait until **PH7** (v1 beta). Meanwhile, **PH2** spends 6–10 engineer-weeks on real-time optimistic sync (`T2.1`), offline edits (`T2.2`), saved views (`T2.3`), and a duplicate GraphQL API (`T2.12`) before a single gate ever runs.

2. **Tasks scheduled too early or too late:**
   - **Too early:** `T2.2` (offline edits), `T2.12` (GraphQL API), `T4.10` (MCP policy tools), `T4.12` (upstream MCP OAuth), and `T5.9`–`T5.10` (Slack integration) all sit in front of the MVP alpha (`PH6`) without testing any differentiation hypothesis.
   - **Too late:** `T3.10` (assign/auto-assign to agent role, [docs/phases.md:792](docs/phases.md:792)) is in PH3 but needed by PH1 to run a pipeline at all; `T3.2` (container and egress isolation, [docs/phases.md:696](docs/phases.md:696)) is in PH3 but needed before PH1 public dogfooding; `T5.1`–`T5.3` (exit gates and evidence, [docs/phases.md:1004-1039](docs/phases.md:1004)) and `T7.2`/`T7.4` (handoff notes and independent reviewer, [docs/phases.md:1270, 1290](docs/phases.md:1270)) are in PH5/PH7 when a minimal Build → Verify → Review gate belongs in PH1/PH2; `T6.1` (Docker Compose install, [docs/phases.md:1144](docs/phases.md:1144)) is in PH6 when it is just an evolution of `T0.3` and should be continuously installable from PH1.

3. **Is the public dogfood in PH1 safe and useful with what PH1 builds?**
   - **Not safe as scoped:** `T1.11` ([docs/phases.md:483](docs/phases.md:483)) runs on a developer machine (`T1.5`) in a bare git worktree (`T1.7`) without container isolation (`T3.2`), relying on Claude Code's internal sandbox. As shown in Section D, Claude Code's sandbox does not restrict `WebFetch`, allows reading host files (`~/.ssh`, `~/.aws`) unless explicitly blocked, and its `ANTHRHOPIC_API_KEY` is in the `claude` process environment where unsandboxed hooks or helper processes can read it. Move `T3.2a`/`T3.2b` (container + egress proxy) into PH1 before `T1.13`.
   - **Not useful enough for the main bet:** As the author admits in `T1.13` Main risk ([docs/phases.md:513](docs/phases.md:513)), PH1 dogfoods only single-stage delegation (`Claude Code` → draft PR) with no exit gates (`T5.1`–`T5.3`) and no Verify stage (`T5.7`). Include a basic CI + independent-reviewer gate in PH1 so the two-week dogfood tests hypothesis 2.

## F. Technical Judgment on the Author's Doubts and Plan Flaws

1. **Doubt 1 — Can `D3` (tool permissions evaluated before each tool call) be enforced?**
   Not through runtime CLI flags and hooks alone, and even less so than the author thinks.
   - **Why the plan's mechanism breaks:** On Claude Code, `--bare` disables all hooks (`S1`) **and** strips the skill listing from system reminders (`S1` line 72), while non-bare mode executes untrusted repo `.claude/settings.json` hooks and `.mcp.json` servers (`S1` line 46) plus `` !`cmd` `` shell injections inside skills (`S4` line 852). Even with hooks enabled, Claude Code `PreToolUse` hooks fail open on crash or timeout unless `"onFailure": "block"` is set (`S2` line 932). On Codex, `PreToolUse` fails open on error/timeout, does not intercept hosted tools (`WebSearch`), and treats `permissionDecision: "ask"` as a hook error that lets the tool run (`S6` lines 298, 401, 692).
   - **What to do instead:** Stop using `--bare` on Claude Code. Run **every** agent invocation inside an ephemeral rootless container with an external network egress proxy (`T3.2a`/`T3.2b`). Before starting the runtime inside the container, have the runner delete or mount an empty read-only directory over the repo's `.claude/`, `.mcp.json`, and `.codex/` paths, then write only myDevToDos-managed configuration and pinned skills (`T4.8`). Configure `PreToolUse` hooks in both runtimes (with `"onFailure": "block"` and `"disableSkillShellExecution": true` on Claude Code, and `allow_managed_hooks_only = true` in `/etc/codex/requirements.toml` on Codex). For `require-approval` (`T4.13`), do **not** return `"ask"` or rely on Codex `PermissionRequest`; have the synchronous `PreToolUse` hook script block and long-poll the control plane until an approver clicks Approve/Deny (or pause the turn if wait exceeds 60 seconds). State plainly in the PRD that container filesystem/egress isolation and the MCP gateway are the hard fail-closed boundaries, and runtime `PreToolUse` hooks are defense-in-depth for built-in tools.

2. **Doubt 2 — Is 41 to 70 engineer-weeks to the MVP realistic, and how to shrink it?**
   The estimate is honest for the 28 P0 requirements as written, which proves the P0 surface is bloated. Cut 15–22 engineer-weeks from the pre-alpha path without sacrificing the core bet:
   - Resolve `D-3` in favor of **attach-first on GitHub Issues** (or a thin Postgres work-item table synced from GitHub Issues), eliminating `T2.1`, `T2.2` (offline edits), `T2.3`, and `T2.4` from MVP (~4–6 weeks saved).
   - Cut `T2.12` (GraphQL API), `R5.1`/`T5.9`/`T5.10` (Slack), and `T4.10`/`T4.12` (MCP policy tools and upstream OAuth; inject static per-role MCP secrets at the gateway instead) from MVP (~6–10 weeks saved).
   - Pull `T5.1`–`T5.3` (gates/evidence) and a minimal `T7.4` (independent Reviewer role) into the MVP in their place. That brings the MVP to **24–38 engineer-weeks**.

3. **Doubt 3 — How should self-hosted installs behind a firewall receive GitHub events?**
   GitHub cannot deliver webhooks to a private RFC1918 address without a public relay or tunnel, and running a multi-tenant webhook relay contradicts the zero-hosted-infrastructure assumption ([docs/PRD.md:34](docs/PRD.md:34)).
   - **What to do instead:** Make **conditional HTTP polling (`ETag` / `If-Modified-Since` with a 15–30 second interval on active PRs/repos)** the default zero-config mode in `T1.8`, `T5.4`, and `T6.1`, with direct inbound webhooks as an optional fast-path when the install has a public URL. With a GitHub App installation token (5,000–15,000 requests/hour), conditional polling (where `304 Not Modified` does not consume primary rate limit quota) easily supports 5–200 engineer teams and guarantees the 15-minute install (`T6.1`) works behind any corporate firewall on first try. Also note that the GitHub App manifest handshake (`S16`) redirects the user's *browser* to `redirect_url` (which works fine on `http://localhost` or an internal VPN URL), so manifest creation works behind a firewall even when inbound webhooks do not.

4. **One additional technical error to fix — Cumulative cost accounting (`T1.6`, `T4.3`, `T4.4`):**
   Because Claude Code's `total_cost_usd` reports cumulative session spend across `--resume` (`S1` line 146), `T1.6` and `T4.3` must store both `session_cumulative_cost_usd` and `turn_delta_cost_usd = current_total - previous_total` per resumed process, and `T4.4` must pass `--max-budget-usd` set to `session_cumulative_cost_usd + remaining_item_budget`.

## G. Evaluation of Section 5 ("Proposed changes to the PRD")

- **Change 1 (Add the six gaps as P0 requirements):** **Agree.** Without human login (`PRD gap 1`), approver permissions (`PRD gap 2`), telemetry/metrics (`PRD gap 5`), and no-cost-reported handling (`PRD gap 6`), the MVP cannot be operated safely or evaluated against its own exit criteria. For gaps 3 and 4, keep the Tester role in the default template (`T5.7`) and narrow "release recorded" (`T5.8`) to recording the merge commit SHA and optional GitHub deployment.
- **Change 2 (Separate `agent role` and `member permission`):** **Agree.** Eliminates an ambiguity that currently infects `F1`, `F3`, `G8`, and the persona table.
- **Change 3 (Re-word `D3` and Policy around the enforcement matrix):** **Agree, with the correction from Section D/F:** include Claude Code's hook failure rules (`onFailure: "block"`) and skill command injection (`disableSkillShellExecution: true`) in the matrix, not just Codex's limits.
- **Change 4 (Alternative P0 cut moving `B8`, `F4`, `B12`, `A5`, `C6` into MVP):** **Strongly agree—make this the primary plan, not a conditional contingency.** Waiting for `T0.5` to prove what [docs/plan-validation.md:164-174](docs/plan-validation.md:164) already shows (that multi-runtime worktree orchestration is already shipped by open-source tools) wastes planning cycles. Move `B8`, `F4`, `B12` (fixed retry cap), and `A5` (checklist) into the MVP now.
- **Change 5 (Define `B6` takeover as branch + transcript + handoff note):** **Agree.** Moving a live OS process across machines is impossible; resuming from the branch and handoff note (plus `.jsonl` transcript where paths match) is honest and testable.
- **Change 6 (Demote `A4` offline edits, `E9` GraphQL, and `E2` Slack from P0):** **Agree, and go further:** also demote `T4.12` (upstream MCP OAuth) to P1 in favor of static per-role MCP secret injection at P0.
- **Change 7 (Phase 0 exit criterion includes a CI gate and reconciles item count):** **Agree.** Require both "two consecutive weeks" and "at least 20 items passing a CI + Reviewer Verify gate before human review."
- **Change 8 (MVP exit criteria: stand-in readiness, ~20 runs/team/week, replay catch rate):** **Agree.** 50 runs/week across 5 alpha teams on day one is an arbitrary hurdle that measures volume rather than gate quality; 20 runs/week plus a >=60% defect catch rate on the `T1.12` replay corpus is a much sharper exit test.
- **Change 9 (State supported MCP versions `2026-07-28` and `2025-11-25` and no token passthrough):** **Agree.** Directly required by `S11` and `S12`.
- **Change 10 (Name the GitHub gate check `mydevtodos/gates`, handle skipped jobs, exclude forks at MVP):** **Agree, with one addition:** treat `neutral` and `stale` check conclusions the same as `skipped` (`S14`).
- **Change 11 (Close "independent project or internal tool"):** **Agree.** Already settled in [docs/PRD.md:33](docs/PRD.md:33).
- **Change 12 (Add open-source competitors and DIY baseline to Landscape):** **Agree.** Essential for honest positioning.
- **Change 13 (Drop or revise 500 concurrent runs per workspace):** **Agree.** Replace with 25 concurrent runs per workspace at v1.
- **Change 14 (State that pinning `C2` and disabling repo skills by default is the P0 supply-chain control):** **Agree, with one addition:** also require `"disableSkillShellExecution": true` (`S4`) or explicit review of `` !`cmd` `` blocks on skill import (`T4.7`).

## Facilitator's checks (Dec 8, 2026)

**Research findings, checked on the pages.** I opened S1, S2, S3 and S6 today and looked for the quoted passages.

- Finding 1, skills in bare mode. Confirmed. S1 says that bare mode "skipping auto-discovery of your hooks, skills, ... MCP servers", that a directory named with `--add-dir` is the only place it loads skills from, and that Claude "doesn't get the list of available skills, including skills from an `--add-dir` folder".
- Finding 2, cost on resume. Confirmed. S1: "When you continue an earlier conversation with `--continue` or `--resume`, the run reports the conversation's whole total, earlier runs' spend included." `T1.6` acceptance 2 and `T4.3` acceptance 1 store `total_cost_usd` per run without a rule for resumed turns.
- Finding 3, hook failure in Claude Code. Confirmed on the substance, with one correction to the validator's wording. S2: a `PreToolUse` hook that fails or times out does not block the tool call unless the hook sets `onFailure` to `block` (v2.1.295 or later); `PreSkillShellCommand` exists. The plan does not say Claude Code hooks fail closed. It leaves their failure behaviour unrecorded at `T4.6` (line 888), and `R0.3` (line 277) already asks for fail-open or fail-closed per tool path. So this is a correction to add, not a false statement in the plan.
- Finding 4, Codex approvals. Confirmed. S6: `permissionDecision: "ask"` is "parsed but not supported yet. Codex marks the hook run as failed, reports the error, and continues the tool call." `PermissionRequest` "doesn't run for commands that don't need approval."
- Finding 5, bubblewrap in a container. Confirmed. S3 has the section "Bubblewrap fails to start inside a container" and says `enableWeakerNestedSandbox` "considerably weakens security".
- Finding 6, the sandbox boundary. Confirmed. S3: default reads allow "credential files such as `~/.ssh` and `~/.aws/credentials`".
- Hooks in bare mode. Corrected the same day (see `docs/plan-discussion.md`). S1 says: "Hooks still don't run in bare mode when you pass them with `--settings`, or in the hooks/hooks.json or hooks manifest key of a plugin you load with a flag. Agent SDK hook callbacks don't run either." So the validator's "`--bare` disables all hooks" is right for hooks that the runner could supply, and the author's statement at `R0.1` (line 256) was right. My first check below was wrong because I had searched one passage only. The adapter's hook strategy therefore cannot rest on bare mode; `R0.1` must test the non-bare configuration in an isolated worktree.
- Not checked: findings 7, the four unmarked claims, and the sources S5 and S7 to S17. The next review round is asked to check more of them.

**Traceability findings, checked in the files.**

- No PH1 task starts a run when an item enters a stage. Confirmed. `T1.4` defines the schema, `T1.5` starts "a run [that] is assigned", and the trigger is in `T3.10` (PH3). PH1's exit criterion 2 cannot be met without part of `T3.10`.
- `D2` "and secrets". Partly confirmed. `T4.11` says in its Research line that the gateway holds upstream credentials, and its acceptance 3 checks that the run's configuration contains none. No acceptance criterion covers storing and injecting static upstream secrets.
- Research tasks in the traceability table: `R0.1`, `R0.2`, `R0.4`, `R0.5`, `R0.6`, `R0.8`, `R0.9` and `R9.1` are absent from the table at lines 65 to 144. `R0.3`, `R0.7`, `R5.1` and `R8.1` appear.
- `T3.3` heading: confirmed. Its Requirements line calls it an enabler.
- The four hidden dependencies: all four confirmed in the text.
- The P2 requirements have no task by design: the overview table says "Not scheduled" for v2.

**Order and scope.** The validator's reading matches mine from before its report: the plan follows the PRD's release plan, and the PRD is the source of truth, so the gates land in PH5. The author put the alternative in proposed changes 4, 6 and 7. Whether to adopt it is a decision for the owner, not a defect of the document.

**Also corrected later:** the validator's budget formula in section F.4 is wrong. The Claude Code CLI reference says that for `--max-budget-usd`, "totals restored from earlier runs don't count toward it", so a resumed run needs the remaining allowance, not the session total plus the remainder.

**Numbers to treat as judgments:** 25 to 42 engineer-weeks before the gates, 24 to 38 engineer-weeks for the smaller MVP, 5,000 to 15,000 requests per hour, a 60% catch rate, 25 concurrent runs, and the 20 runs per team per week.
