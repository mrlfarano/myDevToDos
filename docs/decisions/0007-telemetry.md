# 0007. Telemetry

- **Decision:** D-6
- **Status:** Open (a default applies)
- **Date:** 2026-12-08
- **Owner:** Luis Arano
- **Blocks:** T0.7b, T6.4, T6.5

## Context

A self-hosted project learns nothing about its users unless installs report something. The MVP exit criteria (runs per team, time to first run) need some counts. Users of self-hosted software often treat any outbound connection as a defect.

## Options

1. No telemetry at all. The project learns from interviews and from public dogfooding only.
2. Off by default; when a team turns it on, anonymous counts and version numbers only, with the list of events published in the repository.
3. On by default with a way to turn it off.

## Decision

Not chosen. Default while open: option 2, and nothing is built during the eight-week experiment. No code in the experiment sends data to the project. If a design-partner agreement needs run counts, they are self-reported by the team.

## Consequences of the default

- T6.4 (opt-in telemetry) is not part of the experiment.
- The MVP exit metrics must be measurable without seeing users' data (see decision 0014).

## Revisit when

Before T6.4 starts, and before the first design-partner agreement.
