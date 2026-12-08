# 0008. Model credentials on runners

- **Decision:** D-7
- **Status:** Open (a default applies)
- **Date:** 2026-12-08
- **Owner:** Luis Arano
- **Blocks:** T4.3, T4.4

## Context

A run needs a model credential on the runner. API keys report token usage and cost per call; seat subscriptions (Claude Pro or Max, ChatGPT plans) may report no cost at all, which breaks per-run cost and budgets. R0.7 measures what each kind of login exposes.

## Options

1. API keys only until after the MVP; subscription logins are the first addition afterwards.
2. Both from the start.
3. Subscription logins only.

## Decision

Not chosen. Default while open: option 1. The experiment's runner is configured with an API key; the Codex documentation itself advises against ChatGPT-managed sign-in on public or open-source repositories.

## Consequences of the default

- T4.3 (per-run cost) and T4.4 (budgets) are designed against token and cost figures that an API always returns.
- A team whose developers only have subscriptions cannot run the experiment without an API key. This is accepted for now and recorded as an adoption cost.

## Revisit when

R0.7 reports what subscription logins expose, or a design partner has no API keys.
