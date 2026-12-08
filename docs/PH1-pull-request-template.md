# Suggested PR: PH1 gate experiment + T0.6 threat model

Use when opening the branch that lands PH1 prototype code and governance docs.

## Summary

- Gate experiment (T1.15/T1.16): Verify gate, independent reviewer verdict, smoke tests.
- Claude Code adapter + runner (T1.6 / R0.1 report).
- GitHub App integration paths (T1.8): installation token API, draft PR REST, check-run reads, `mydevtodos/gates` publish.
- Threat model (T0.6): threats, mitigations, tasks; pending dual approval per [`threat-model-approval.md`](threat-model-approval.md).

## Test plan

- [ ] `npm ci && npm run build && npm run lint && npm test`
- [ ] `npm run smoke:gate`
- [ ] `npm run smoke:github-checks` (optional; needs `gh auth`)
- [ ] Two reviewers (not author) check boxes in [`threat-model.md`](threat-model.md)

## T0.6 reviewers

Follow [`threat-model-approval.md`](threat-model-approval.md). Suggested commit trailer on approval: `docs: approve PH1 threat model (T0.6)`.