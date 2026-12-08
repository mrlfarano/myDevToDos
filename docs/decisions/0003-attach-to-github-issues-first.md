# 0003. Attach to GitHub Issues first

- **Decision:** D-3
- **Status:** Decided
- **Date:** 2026-12-08
- **Owner:** Luis Arano
- **Blocks:** T1.2, T1.3, T1.14, PH2

## Context

PRD v0.2 put a full work tracker (local-first board, real-time sync, offline edits) in the first release and the connection to other trackers later. Two independent reviews found the same problem: teams will not move their issues to try an open-source tool, and the tracker is the least differentiating part. The reasons to run myDevToDos are the pipeline policy, the evidence gates and the record of what an agent did.

## Options

1. Standalone tracker first, as the PRD ordered. A team migrates its issues to use the product.
2. An agent layer over the tracker a team already has. GitHub Issues is the first host.
3. Both at once, with two-way sync from the start.

## Decision

Option 2. GitHub Issues is where work items live. myDevToDos reads them, adds what a pipeline needs, and writes back only what the host is for.

| Field | Owned by | Written by |
| --- | --- | --- |
| Issue number, title, body, open or closed state | Host (GitHub) | People, and myDevToDos only when a person asks |
| Host labels other than the stage label | Host | People |
| Human assignees, pull request lifecycle, code reviews | Host | People, GitHub |
| Acceptance criteria with stable identifiers, target repository | myDevToDos | myDevToDos |
| Stage of each item, mirrored as one label per stage | myDevToDos | myDevToDos |
| Runs, traces, cost, evidence, gate decisions, approvals | myDevToDos | myDevToDos |

The connection to GitHub sits behind a host adapter interface so that another host (GitLab, Jira) can be added without touching the pipeline, the gates or the run ledger (requirement A8).

## Consequences

- Requirements A1 to A4 and A6 change shape in PRD v0.3: the run queue and the item view are built from host issues; real-time board sync, offline edits and saved views leave the MVP.
- T1.3 becomes an accessible run queue over issues. T1.2 becomes an issue projection plus a local ledger of criteria and runs.
- The PRD's v1 exit criterion "three teams migrate fully from another tracker" becomes "three teams still run 25 or more agent runs a week four weeks after installing".
- R0.10 (two days) exists to disprove this decision before PH1 is built on it.
- A standalone tracker remains possible later behind the same host adapter interface.

## Revisit when

R0.10 shows that mirroring the stage as a label, or linking criteria to issues by number, cannot meet the product's performance and portability targets; or teams ask for a built-in board.
