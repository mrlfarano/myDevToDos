# 0004. Run the eight-week gate experiment first

- **Decision:** D-13
- **Status:** Decided
- **Date:** 2026-12-08
- **Owner:** Luis Arano
- **Blocks:** PH1 exit criterion 2, PH2 start, T1.15, T1.16

## Context

The product's central claim is that a fixed Verify stage, with CI evidence and an independent reviewer, catches enough bad agent code that people review a pull request in minutes instead of re-checking it. In the PRD's order that claim is first tested after 35 to 60 engineer-weeks of work on the board, the API, the runner service and the MCP gateway. An eight-week experiment tests it first for 1.2 to 2.0 engineer-weeks more in total, because some general parts are rebuilt wider later.

## Options

1. The PRD's release order: complete the prototype, then the MVP, then multi-agent pipelines.
2. The eight-week experiment ("Alternative track" in `docs/phases.md`): build only the thin slice, with a fixed Build, Verify, Review pipeline, and measure the gate on real issues from the project's own repository.
3. Write the gate engine as a library with no product around it and test it on past pull requests only.

## Decision

Option 2. Weeks are counted from the start of the build; week 1 is the week of 2026-12-08.

- Weeks 1: decisions and licence (this set of records), a reduced T0.5, R0.10.
- Weeks 2 to 3: narrow T0.3 and T0.4, issue intake (T1.14), runner, worktree and adapter (T1.5 to T1.8), isolation (T1.17), cancel (T1.10); start the replay corpus (T1.12).
- Weeks 4 to 5: the fixed gate (T1.15) and the independent verdict (T1.16), tested privately on paired defective and clean cases.
- Week 6: repeat with the narrow Codex adapter (T3.4); finish the dogfood safety controls (T1.11) and record D-11.
- Weeks 7 to 8: run in public on the project's repository (T1.13) and measure against the do-it-yourself baseline with the T5.11 method.

Deferred until the result is reviewed: T2.1 to T2.3, T2.12, T4.6a, T4.6b, T4.9 to T4.12, T4.14, R5.1, T5.9, T5.10, T3.8, T6.1b and T7.3.

Budget: about 80 engineer-days for two engineers over eight weeks, as estimated in the plan discussion; a smaller team stretches the calendar.

## Consequences

- PH1 exit criterion 2 becomes: every working day of two consecutive public weeks, at least one item passes Build, the Verify gate with an independent verdict, and Review. The dogfood report adds catch rate, false rejection rate, time to decision and cost.
- PRD v0.3 renames release Phase 0 to "Prototype and gate experiment".
- The experiment's tasks are written for one runtime and one host. General parts are rebuilt wider afterwards.
- The review at the end of week 8 decides one of three outcomes: continue with the PRD order; redesign the gate; or stop.

## Revisit when

The week-8 review.
