# 0014. Exit thresholds for the MVP

- **Decision:** D-14
- **Status:** Open. Must be recorded before design-partner data is collected
- **Date:** 2026-12-08
- **Owner:** Luis Arano
- **Blocks:** T6.5

## Context

The PRD gives MVP exit criteria that the plan reviews found not measurable as written: "5 design-partner teams run 50 or more agent runs a week each" and "autonomy rate above 30%" depend on telemetry that does not exist (decision 0007) and on a definition of autonomy. Thresholds set after seeing data are not thresholds.

## Options

1. Keep the PRD's numbers: five teams, 50 or more runs a week each, autonomy above 30%.
2. Fewer, measurable criteria, set before any data is collected.

## Decision

Open. The PRD's numbers stay as the default. Proposed criteria, each measurable without the project seeing a team's data, to be confirmed or replaced by the owner before the first design partner starts:

- Gate catch rate on the replay benchmark (T5.11) at or above a floor set before the benchmark is run.
- Install to first run in under 15 minutes, timed by a person who did not build the product.
- Median human review of a gated pull request under 10 minutes, self-reported.
- Three teams still running 25 or more agent runs a week, four weeks after installing, self-reported.

## Consequences of leaving it open

- T6.5 cannot compute the exit report.
- The week-8 review of the gate experiment uses the first and third criteria only, and says so.

## Revisit when

Before the first design-partner agreement is signed, and at the week-8 review.
