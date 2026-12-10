# 0001. No hosted or paid tier

- **Decision:** D-1
- **Status:** Decided
- **Date:** 2026-12-08
- **Owner:** Luis Arano
- **Blocks:** D-2, T0.2

## Context

The first PRD draft described a commercial product with a control plane that the vendor hosts, sold per seat. The project is now open source and self-hosted by the teams that use it. Whether a hosted tier could exist later decides the licence (D-2), the weight given to single sign-on, audit and compliance requirements, and how the install is designed.

## Options

1. No hosted tier. The project ships self-hosted software only.
2. No hosted tier now, with the right to add one later under a copyleft licence and a contributor agreement.
3. A hosted tier as the main product, with self-hosting as an option for paying teams.

## Decision

Option 1. myDevToDos is software that a team installs and operates. The team's issue data, model keys and runners stay on the team's infrastructure. No account with the project is needed to use it. If the project ever earns money, it will be through paid features inside the self-hosted product or through support, decided then.

## Consequences

- Requirements that exist for a vendor-hosted service drop in priority: SOC 2, single sign-on, SCIM and data residency. G10 stays in the plan for large self-hosted installs only.
- There is no platform fee. Model spend passes through on the team's own keys.
- D-2 can be a permissive licence without a contributor agreement.
- The one-command self-hosted install (G9, T6.1a) is the front door of the product and moves earlier than the PRD's MVP phase.
- There is no telemetry channel to the project unless the team turns it on (D-6).

## Revisit when

At v1 general availability, or when a team asks to pay for a hosted service.
