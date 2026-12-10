# Test strategy (T0.4)

## Levels

| Level | What runs | Where | Gate |
| --- | --- | --- | --- |
| Unit | Pure functions, schema parsing, storage ping | `npm test` per package | Every PR |
| Integration | Control plane `/health` with in-memory SQLite | `@mydevtodos/control-plane` Vitest + `app.inject` | Every PR |
| Contract | Runtime adapter JSON events (future) | `contract/` harness from T3.5 | When adapters change |
| End-to-end | Issue label → run → gate → PR (future) | Dogfood on this repository | PH1 exit |

## CI pipeline

GitHub Actions workflow [`.github/workflows/ci.yml`](../.github/workflows/ci.yml):

- Node 22 and 24 matrices
- Biome lint
- Vitest across workspaces
- Full `npm run build`
- Licence allow-list ([`scripts/check-licenses.mjs`](../scripts/check-licenses.mjs))
- DCO check on pull requests ([`scripts/check-dco.mjs`](../scripts/check-dco.mjs))

## Supply chain

- `npm audit` is available locally; CI may add a severity threshold after the first dependency review.
- Merge to `main` should keep lockfile changes intentional (review `package-lock.json` in PRs).

## What is not automated yet

- Container image scans (SBOM generation lands with T0.4 follow-up in Docker build)
- Playwright tests for the product web UI (the static marketing site has separate QA)
- Replay benchmark for gates (T1.12, T5.11)