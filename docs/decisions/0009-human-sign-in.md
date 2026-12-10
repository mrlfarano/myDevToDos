# 0009. How people sign in

- **Decision:** D-8
- **Status:** Open (a default applies)
- **Date:** 2026-12-08
- **Owner:** Luis Arano
- **Blocks:** T1.1

## Context

People approve gate overrides and steer runs, so the product must know who they are. The repository has no human authentication requirement at P0, which both plan reviews flagged. The first host is GitHub, and self-hosted installs must work without inbound connections from the internet.

## Options

1. GitHub sign-in (OAuth). People use the identity they already have on the host.
2. OpenID Connect, for teams with their own identity provider.
3. A local username and password in the product's own database.

## Decision

Not chosen. Default while open: option 1, with option 2 added later for enterprise installs. During the experiment, on the project's own repository, only maintainers sign in. A development mode that accepts a local token exists for tests and refuses to start unless the process is marked as running in development.

## Consequences of the default

- T1.1 implements GitHub sign-in only.
- Single sign-on for companies (requirement G10) becomes an OpenID Connect addition, not a rebuild.

## Revisit when

Before T1.1 is built, and when a design partner asks for its own identity provider.
