# 0010. How gates are enforced on GitHub

- **Decision:** D-9
- **Status:** Open (a default applies; R0.8 is to confirm it)
- **Date:** 2026-12-08
- **Owner:** Luis Arano
- **Blocks:** T5.3

## Context

A gate that only shows a warning in the product's own interface can be bypassed by merging on GitHub. The gate must block a merge on the host where people work, and it must not be countable by a same-named check from another source.

## Options

1. One check run named `mydevtodos/gates` on the head commit, which the repository owner sets as a required status check in the branch protection rule. myDevToDos moves its stage label only when the gate passes.
2. A pull request review posted by the gate, which a person can dismiss.
3. A merge queue rule that calls back to the install.

## Decision

Not chosen. Default while open: option 1. The check is created by the GitHub App that the install owns, reports success only when every piece of evidence for the current head commit passed, and is re-created as pending when a new commit is pushed. R0.8 confirms the limits of self-hosted installs (polling, no inbound webhooks) for this design.

## Consequences of the default

- The rule itself is the repository owner's setting; the product documents it and checks that it exists.
- GitHub identity of the check (the App) is what makes a same-named check from another producer distinguishable.

## Revisit when

R0.8 reports that a self-hosted install cannot create check runs reliably, or a host other than GitHub is added.
