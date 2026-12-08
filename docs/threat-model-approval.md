# Threat model approval checklist (T0.6)

Open a PR that includes only governance + PH1 gate experiment docs (or the full PH1 branch). Reviewers use [`PH1-gate-experiment-checklist.md`](PH1-gate-experiment-checklist.md) for automated vs human gates.

Use this checklist on the pull request that updates [`docs/threat-model.md`](threat-model.md).

## Acceptance #1 (document)

- [ ] Every threat listed in phases T0.6 appears in the threat table with mitigation and owning task.
- [ ] D-11 in [`docs/decisions/0012-public-dogfooding.md`](decisions/0012-public-dogfooding.md) links to the approved model.

## Acceptance #2 (humans)

- [ ] Author signs off in `docs/threat-model.md` Approvals section.
- [ ] A second reviewer who is **not** the author signs off in the same section.

## Suggested PR title

`docs: approve PH1 threat model (T0.6)`

When both approvals are checked, public dogfood may proceed per D-11 after T1.11 and T1.17 pass on the dogfood runner.