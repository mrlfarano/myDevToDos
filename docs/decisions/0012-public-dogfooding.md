# 0012. Public dogfooding and the runner profile

- **Decision:** D-11
- **Status:** Open (a default applies)
- **Date:** 2026-12-08
- **Owner:** Luis Arano
- **Blocks:** T1.13

## Context

The experiment's runs are started from public issues, which anyone can open. An agent with write access to a repository and a model key is a target: a crafted issue could try to make it push, spend, or reveal a secret. The threat model ([docs/threat-model.md](../threat-model.md), T0.6) and the safety controls (T1.11) exist to bound that risk. **Go/no-go:** public runs start when that threat model has two human approvals and T1.17 plus T1.11 tests pass on the dogfood runner.

## Options

1. Container isolation plus the runtime's own controls: sandbox for shell commands, tool permissions, no repository MCP servers, prepared read-only configuration.
2. Option 1 plus an egress proxy that limits which hosts the agent can reach, before any public run.
3. Private dogfooding only until the full isolation (T3.2b) exists.

## Decision

Not chosen. Default while open: option 1. Public runs start when the threat model is approved by two people and T1.17 and all six T1.11 tests pass on the dogfood runner. Nobody outside the project is invited to connect a repository until the egress proxy exists. The record lists every path that stays unconfined; the list is written when T0.6 is approved.

## Consequences of the default

- The project accepts the risk of its own public issues for eight weeks, with a spending cap per run and per day.
- Option 2 moves 0.6 to 1.0 engineer-weeks into PH1; option 3 needs a change to the PRD's Phase 0 exit criterion.

## Revisit when

The threat model is approved, and at the start of week 6.
