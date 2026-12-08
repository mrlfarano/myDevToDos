# Decisions

One record per decision. A record is short: the question, the options, the choice or the default that applies until someone chooses, what follows, and when to look at it again. A decided record is not edited later; a new record supersedes it and both stay here.

Owner of every record: Luis Arano (project owner), unless the record says otherwise. Decisions marked **Open** apply the stated default and must be closed before the tasks listed under "Blocks" start.

| Decision | Question | Status | Record |
| --- | --- | --- | --- |
| D-1 | Will there be a hosted or paid tier? | Decided Dec 8, 2026: none planned | [0001](0001-no-hosted-tier.md) |
| D-2 | Licence and contributor agreement | Decided Dec 8, 2026: Apache-2.0 with a Developer Certificate of Origin | [0002](0002-license-apache-2-dco.md) |
| D-3 | Standalone tracker first, or an agent layer over an existing tracker first | Decided Dec 8, 2026: attach to GitHub Issues first | [0003](0003-attach-to-github-issues-first.md) |
| D-4 | Team size, target date, security sign-off owner, penetration test budget | Open | [0006](0006-team-and-schedule.md) |
| D-5 | Stack: language, database, event store, durable workflow | Decided Dec 8, 2026: TypeScript on Node, SQLite, an event ledger | [0005](0005-stack.md) |
| D-6 | Telemetry | Default applies, not chosen | [0007](0007-telemetry.md) |
| D-7 | Model credentials on runners | Default applies, not chosen: API keys only until after the MVP | [0008](0008-model-credentials.md) |
| D-8 | How people sign in | Default applies, not chosen: GitHub sign-in | [0009](0009-human-sign-in.md) |
| D-9 | How gates are enforced on GitHub | Default applies, to be confirmed by R0.8 | [0010](0010-gate-enforcement.md) |
| D-10 | Later runtimes | Open, from R8.1 | [0011](0011-later-runtimes.md) |
| D-11 | Public dogfooding: go or no-go, and the runner profile | Default applies, not chosen | [0012](0012-public-dogfooding.md) |
| D-12 | Name and positioning check | Open | [0013](0013-name-check.md) |
| D-13 | Order of work: PRD order, or the eight-week gate experiment first | Decided Dec 8, 2026: gate experiment first | [0004](0004-gate-experiment-first.md) |
| D-14 | Exit thresholds for the MVP | Open. Must be recorded before partner data is collected | [0014](0014-mvp-exit-thresholds.md) |

## How to add a record

1. Copy the template below into `docs/decisions/NNNN-short-name.md` with the next free number.
2. Fill it in. List the options you did not choose with the reason.
3. Add a row to the table above. Keep the `D-n` number from `docs/phases.md` section 4 so the plan and the records agree.
4. If the record supersedes another, set that record's status to "Superseded by NNNN" and leave its text as written.

## Template

```markdown
# NNNN. Short title

- **Decision:** D-n (see `docs/phases.md`, section 4)
- **Status:** Proposed | Decided | Open (default applies) | Superseded by NNNN
- **Date:** YYYY-MM-DD
- **Owner:** Name
- **Blocks:** Task IDs that cannot start until this is closed

## Context

Why the question matters now, in a few sentences.

## Options

1. Option. Good because ... Bad because ...
2. Option. ...

## Decision

What was chosen, or the default that applies while the record is open.

## Consequences

What becomes easier, harder or different. Which documents change.

## Revisit when

The event or measurement that should reopen the record.
```
