# 0002. Apache-2.0 licence with a Developer Certificate of Origin

- **Decision:** D-2
- **Status:** Decided
- **Date:** 2026-12-08
- **Owner:** Luis Arano
- **Blocks:** T0.2 and every code commit

## Context

The repository was public with planning documents and no licence file. Without a licence, nobody may use, change or distribute the software, and a company's legal review stops at the first question. The choice interacts with D-1 (no hosted tier) and with how contributions arrive: adapters, starter skills and pipeline templates are the contributions the project wants.

## Options

1. Apache-2.0 with a Developer Certificate of Origin (DCO). Every commit carries a `Signed-off-by` line; no separate agreement.
2. MIT with a DCO. Shorter, but no explicit patent licence and no notice file.
3. AGPL-3.0 with a contributor agreement. Needed only to keep the option of selling a proprietary hosted tier, which D-1 rules out.

## Decision

Option 1. The `LICENSE` file on the default branch is the Apache License, Version 2.0; the `NOTICE` file carries the line `Copyright 2026 myDevToDos contributors`. Contributions are made under the DCO 1.1: each commit must contain a `Signed-off-by` line with the contributor's name and email, added with `git commit -s`. Continuous integration rejects a pull request that contains an unsigned commit. There is no contributor licence agreement.

Dependency rule: the project uses only dependencies under Apache-2.0, MIT, ISC, BSD-2-Clause, BSD-3-Clause, 0BSD, MPL-2.0 or an equivalent permissive licence. CI fails on anything else. Agent runtimes are separate programs that the runner starts; they keep their own licences and are not distributed with the project.

## Consequences

- Anyone may host, change and redistribute the software, including as a paid service. This is accepted.
- Enterprise legal review is routine.
- Contributions need no signing step beyond the commit itself.
- The project cannot make the core copyleft later for the code already contributed.

## Revisit when

Only together with D-1.
