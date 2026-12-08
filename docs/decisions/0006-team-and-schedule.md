# 0006. Team size, target date, security sign-off and test budget

- **Decision:** D-4
- **Status:** Open
- **Date:** 2026-12-08
- **Owner:** Luis Arano
- **Blocks:** approval of the threat model (T0.6), the penetration test (T7.13), every date in the plan

## Context

The plan is written in engineer-weeks. Turning them into calendar dates needs the number of people and the days each can give. The threat model must be approved by two people before public dogfooding, and the penetration test in v1 needs a budget. None of these is known yet.

## Options

For team size: one or two people (the experiment takes two to three times longer in calendar weeks), or three to five people (the control plane and the adapters can be built in parallel).

## Decision

Open. Until it is closed:

- The eight-week experiment (decision 0004) assumes two engineers working most of their time. With fewer people the calendar stretches and the week-8 review moves; the order of work does not change.
- Dates in `docs/phases.md` stay in weeks from the start of the build.
- The threat model needs a second approver. Until one is named, public dogfooding does not start (decision 0012).

## What closes it

Four lines from the owner: number of engineers and days per week; date of the week-8 review; name of the second approver for the threat model; whether a penetration test is funded before v1.

## Revisit when

The owner answers; or at the week-4 checkpoint if the plan is behind.
