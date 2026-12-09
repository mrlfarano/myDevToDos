# PH1 gate experiment — completion checklist

Use this against decision [D-13](decisions/0004-gate-experiment-first.md). Commands assume repo root after `npm ci && npm run build`. Quick smoke bundle (no unit tests): `npm run verify:ph1`. With `MDT_CONTROL_PLANE_URL` + `MDT_RUNNER_SETUP_TOKEN`: `npm run verify:ph1:live`.

## Automated evidence (agent-verifiable)

| Check | Command / artifact | Expected |
| --- | --- | --- |
| R0.1 report | [`docs/research/R0.1-claude-headless.md`](research/R0.1-claude-headless.md) | Profile, controls table, smoke log |
| T1.6 adapter | `npm test -w @mydevtodos/adapters-claude` | Pass; `run-args`, `events`, overlay tests |
| T1.6 runner wire | `npm test` + [`packages/runner/src/execute-run.ts`](../packages/runner/src/execute-run.ts) | Implements worktree + adapter |
| T1.8 acc #3 logs | `npm test -w @mydevtodos/control-plane` (`persists redacted tokens…`) | `ghs_*` stripped on `finishRun` |
| Segment cost | `npm test -w @mydevtodos/core` (`runs.test.ts`) | Delta charging |
| T1.15/T1.16 gate | `npm run smoke:gate` | `gate-flow-smoke: ok` |
| T1.15/T1.16 live API | `./scripts/hammer/ph1-gate-api-smoke.sh` (Hammer) or `./scripts/ph1-gate-api-smoke-remote.sh` with `MDT_CONTROL_PLANE_URL` | `ph1-gate-api-smoke*: ok` (blocked → evidence → review_entered) |
| T1.15 API paths | `npm test -w @mydevtodos/control-plane` | `allows review after CI and reviewer verdict via API` |
| T1.16 correlated errors | `correlated-errors.test.ts` | Slice passes until T1.12 corpus |
| T0.6 content | [`docs/threat-model.md`](threat-model.md) | T0.6 threat rows + D-11 link |
| CI | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | lint, test, build, smoke:gate |
| T1.8 check reads (PAT) | `npm run smoke:github-checks` / PR head SHA | Lists check-runs; `evaluateCiChecks: success` when matrix jobs `verify (22)`/`(24)` pass |
| T1.8 App token mint | `npm run smoke:github-app` (`REQUIRE_GITHUB_APP=1` to fail if unset) | `check-github-app-smoke: ok` after `GITHUB_APP_*` on control plane |
| T1.8 installation-token API | `./scripts/hammer/installation-token-smoke.sh` | `503 github_app_not_configured` until App env; `EXPECT_INSTALLATION_TOKEN=200` after |

## Human / environment gates (not automatable here)

| Check | Owner action |
| --- | --- |
| T0.6 acceptance #2 | Open PR; two reviewers sign [`threat-model.md`](threat-model.md) per [`threat-model-approval.md`](threat-model-approval.md) |
| T1.8 App | Funnel + `MDT_PUBLIC_URL=https://hammer-1.tailf3701e.ts.net ./scripts/setup-github-app.sh`; callback `code` → [`scripts/convert-github-app-manifest.sh`](../scripts/convert-github-app-manifest.sh); merge `GITHUB_APP_*` into `.env` / Coolify |
| T1.8 live PR | Implementer run → draft PR on GitHub; installation token not in run logs | PAT/gh: `./scripts/ph1-git-publish-smoke.sh` (any host with `gh`) or `./scripts/hammer/smoke-git-publish.sh` on Hammer; App still required for installation-token path + `mydevtodos/gates` |
| T1.15 live check | `mydevtodos/gates` **success** on candidate commit when CI + verdict pass |
| T1.16 acc #3 full | Run T1.12 corpus through gates; replace correlated-error slice |
| R0.1 live negatives | `RUN_CLAUDE_NEGATIVE=1` + `npm test -w @mydevtodos/adapters-claude` with Claude installed | Verified locally Dec 8, 2026 (claude 2.1.337); see R0.1 controls table |

## Suggested live dry run

1. Control plane + runner with `MDT_RUNNER_STUB=0`, `ANTHROPIC_API_KEY`, matching `MDT_RUNNER_SETUP_TOKEN`.
2. Ingest test issue with `agent:delegate` + `stage:build`; wait for PR link on card.
3. Move label to `stage:verify`; run reviewer (`MDT_RUNNER_ROLE=reviewer`); sync CI via GitHub or `POST /api/v1/gates/ci`.
4. Attempt `stage:review` without evidence → blocked on card; add evidence → `review_entered`.