# PH1 gate experiment — completion checklist

Use this against decision [D-13](decisions/0004-gate-experiment-first.md). Commands assume repo root after `npm ci && npm run build`. Quick smoke bundle (no unit tests): `npm run verify:ph1`. With `MDT_CONTROL_PLANE_URL`, `MDT_RUNNER_SETUP_TOKEN` and `MDT_REVIEWER_SETUP_TOKEN`: `npm run verify:ph1:live`.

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
| Operator auth (T1.5, T1.11) | `npm test -w @mydevtodos/control-plane` | `refuses operator routes without the setup token…`, `registers a reviewer only with the reviewer setup token` |
| T1.16 verdict path | `npm test -w @mydevtodos/control-plane` (`…explicit verdict sent with a reviewer run result…`), `npm test -w @mydevtodos/core` (`post-finish.test.ts`), `npm test -w @mydevtodos/runner` (`review.test.ts`) | Verdict bound to the PR head; refused verdicts are events; `run_not_owned`; marker parsing; read-only candidate; env allowlist; token off the command line |
| CI evaluation | `npm test -w @mydevtodos/core` (`gates.test.ts`) | One failed check → failure |
| Runner lease | `npm test -w @mydevtodos/core` (`runner-lease.test.ts`) | Lost runner → run failed |
| Manifest state | `npm test -w @mydevtodos/control-plane` (`…manifest callback whose state was not recorded…`) | 400 without a recorded state |
| Spend cap | `npm test -w @mydevtodos/adapters-claude` (`run-args.test.ts`) | `--max-budget-usd` always passed |
| Agent environment (second review) | `npm test -w @mydevtodos/adapters-claude` (`run-env.test.ts`) | Child environment exactly as given; App key absent |
| Verdict only from a finished result | `npm test -w @mydevtodos/runner` (`review.test.ts`) | Quoted, unfinished or repeated marker → no verdict |
| Result delivered twice | `npm test -w @mydevtodos/core` (`finish-run.test.ts`) | Second delivery 200 `duplicate`; late result 409 |
| Head change from GitHub | `npm test -w @mydevtodos/core` (`post-finish-sync.test.ts`) | Item in Review returns to Verify; reviewer run queued |
| Runner identities | `npm test -w @mydevtodos/control-plane` | Idle runner 403 `no_active_run`; list, revoke, resume |
| Container images | CI job `images` | Both images build; Compose smoke lists the runner |
| T1.16 correlated errors | `correlated-errors.test.ts` | Slice passes until T1.12 corpus |
| T0.6 content | [`docs/threat-model.md`](threat-model.md) | T0.6 threat rows + D-11 link |
| CI | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | lint, test, build, smoke:gate |
| T1.8 check reads (PAT) | `npm run smoke:github-checks` / PR head SHA | Lists check-runs; `evaluateCiChecks: success` when matrix jobs `verify (22)`/`(24)` pass |
| T1.8 App token mint | `npm run smoke:github-app` (`REQUIRE_GITHUB_APP=1` to fail if unset) | `check-github-app-smoke: ok` after `GITHUB_APP_*` on control plane |
| T1.8 installation-token API | `MDT_DEPLOY_HOST=hammer EXPECT_INSTALLATION_TOKEN=200 ./scripts/hammer/installation-token-smoke.sh` | `503 github_app_not_configured` until App env; `EXPECT_INSTALLATION_TOKEN=200` after (passes on Hammer since Dec 9, 2026: App ID 6124975, installation 190751840) |

## Human / environment gates (not automatable here)

| Check | Owner action |
| --- | --- |
| T0.6 acceptance #2 | Open PR; two reviewers sign [`threat-model.md`](threat-model.md) per [`threat-model-approval.md`](threat-model-approval.md) |
| T1.8 App | Done Dec 9, 2026 (by hand in GitHub settings; manifest page verified against GitHub's intake). For a new App: `MDT_PUBLIC_URL=https://hammer-1.tailf3701e.ts.net MDT_CONTROL_PLANE_URL=http://127.0.0.1:9080 ./scripts/setup-github-app.sh`; callback `code` + `state` → [`scripts/convert-github-app-manifest.sh`](../scripts/convert-github-app-manifest.sh); merge `GITHUB_APP_*` into `.env` / Coolify |
| T1.8 live PR | Implementer run → draft PR on GitHub; installation token not in run logs | PAT/gh: `./scripts/ph1-git-publish-smoke.sh` (any host with `gh`) or `./scripts/hammer/smoke-git-publish.sh` on Hammer; App still required for installation-token path + `mydevtodos/gates` |
| T1.15 live check | `mydevtodos/gates` **success** on candidate commit when CI + verdict pass |
| T1.16 acc #3 full | Run T1.12 corpus through gates; replace correlated-error slice |
| R0.1 live negatives | `RUN_CLAUDE_NEGATIVE=1` + `npm test -w @mydevtodos/adapters-claude` with Claude installed | Verified locally Dec 8, 2026 (claude 2.1.337); see R0.1 controls table |

## Suggested live dry run

1. Control plane with `MDT_RUNNER_SETUP_TOKEN` and `MDT_REVIEWER_SETUP_TOKEN`; implementer runner (`MDT_RUNNER_STUB=0`, `ANTHROPIC_API_KEY`) and reviewer runner (`MDT_RUNNER_ROLE=reviewer`, `MDT_REVIEWER_SETUP_TOKEN`) registered with their own secrets.
2. Ingest a test issue with `agent:delegate` + `stage:build` (operator token on the call); wait for the draft PR link on the card.
3. Move the label to `stage:verify`; the reviewer runner checks the candidate commit read-only and ends with `VERDICT: PASS|FAIL`; CI arrives through `POST /api/v1/gates/ci` (operator token) until T5.4.
4. Attempt `stage:review` without evidence → blocked on card with the missing evidence named; with CI success and a pass verdict for the same commit → `review_entered`.

Security review of the prototype (Dec 9, 2026) found and fixed: unauthenticated write routes on a public URL, one shared registration token for implementers and reviewers, verdicts inferred from transcript text, the installation token on the git command line, the literal `main` PR base, overlapping runner claims, a dead cost branch and no spending cap. Details and open residual risks: [`threat-model.md`](threat-model.md).