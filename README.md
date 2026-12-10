# myDevToDos

myDevToDos is open-source software for **teams** that run coding agents on **their own infrastructure**. It attaches to **GitHub Issues**, runs agents under a declared pipeline (`mydevtodos.yaml`), and blocks human review until **evidence gates** pass.

The product is under active development. Planning lives in [docs/PRD.md](docs/PRD.md) and [docs/phases.md](docs/phases.md). Decisions are recorded in [docs/decisions/](docs/decisions/).

## Status

| Area | Status |
| --- | --- |
| Public site | [Live on GitHub Pages](https://mrlfarano.github.io/myDevToDos/) |
| Application | Skeleton control plane, runner, web UI, and CLI (`packages/`) |
| Gate experiment | In progress — [PH1 checklist](docs/PH1-gate-experiment-checklist.md), [threat model](docs/threat-model.md) (T0.6); decision [0004](docs/decisions/0004-gate-experiment-first.md) |

## Try the skeleton

```bash
export MDT_RUNNER_SETUP_TOKEN="$(openssl rand -hex 16)"        # operator secret; no default
export MDT_IMPLEMENTER_SETUP_TOKEN="$(openssl rand -hex 16)"    # runner registration; no default
docker compose up --build
```

Open http://localhost:8080 and http://localhost:8080/health. See [docs/install.md](docs/install.md).

## Contribute

Read [CONTRIBUTING.md](CONTRIBUTING.md). Licence: [Apache-2.0](LICENSE). Security: [SECURITY.md](SECURITY.md).

## Website

The marketing site is static HTML in [site/](site/). GitHub Actions publishes it on changes to `site/` on `main`.