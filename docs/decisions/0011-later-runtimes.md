# 0011. Later runtimes

- **Decision:** D-10
- **Status:** Open
- **Date:** 2026-12-08
- **Owner:** Luis Arano
- **Blocks:** T8.3, T8.4

## Context

The experiment builds adapters for Claude Code and Codex. The next runtime is chosen by what design partners use, not by preference.

## Options

Cursor, GitHub Copilot CLI, a generic adapter for any command-line agent that streams JSON lines, or another runtime named by a design partner.

## Decision

Open. R8.1 (two days of research) proposes an order from design-partner demand and from how well each runtime can be driven and constrained headlessly.

## Revisit when

R8.1 reports, or a design partner asks for a specific runtime.
