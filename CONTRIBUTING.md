# Contributing to myDevToDos

Thank you for helping build myDevToDos. The project is early: planning docs are in [docs/](docs/), the public site explains the intended workflow, and the application packages under [packages/](packages/) are the place for code.

## Before you open a pull request

1. Open an [idea issue](.github/ISSUE_TEMPLATE/idea.yml) if the change is not already agreed. One pull request should address one issue.
2. Read [docs/phases.md](docs/phases.md) to see which phase owns the behaviour you are changing. Do not build P2 scope into a P0 task without a decision record.
3. Follow [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Developer Certificate of Origin

This project uses the [Developer Certificate of Origin 1.1](https://developercertificate.org/) with the [Apache-2.0](LICENSE) licence. Every commit must include a line:

```text
Signed-off-by: Your Name <your@email.com>
```

Add it with `git commit -s`. Pull requests are checked by [scripts/check-dco.mjs](scripts/check-dco.mjs).
Merge commits are exempt. Pull requests opened by Dependabot skip the sign-off check,
because Dependabot cannot sign off; they go through the same tests and review as any other.

## Local setup

Requirements: Node.js **22.19+** (see [docs/decisions/0005-stack.md](docs/decisions/0005-stack.md)), Docker for the all-in-one install.

```bash
npm install
npm run build
npm test
npm run lint
```

Run the stack locally (control plane + runner):

```bash
npm run dev
```

Or with Docker:

```bash
docker compose up --build
```

- Control plane: http://localhost:8080 (web UI and `/health`)
- Runner health: http://localhost:8081/health

Environment variables are documented in [docs/install.md](docs/install.md).

## Dogfood labels (GitHub Issues)

When the gate experiment runs on this repository, only maintainers may add these labels:

| Label | Meaning |
| --- | --- |
| `agent:delegate` | Maintainer authorization: an agent may start a run on this issue |
| `stage:build` | Item is in the Build stage (agent implementing) |
| `stage:verify` | Waiting for CI evidence and an independent verifier verdict |
| `stage:review` | Gates passed; waiting for a human reviewer |
| `stage:done` | Merged and recorded |

Contributors without triage access cannot apply `agent:delegate` or stage labels. See T0.2 acceptance in [docs/phases.md](docs/phases.md).

## Code style

- TypeScript, ES modules, [Biome](https://biomejs.dev/) for format and lint (`npm run lint`).
- Tests with [Vitest](https://vitest.dev/) where behaviour changes.
- Security-sensitive paths: add a short `# SECURITY-REVIEW:` comment only when the enterprise baseline in the repo rules applies (auth, shell, user-controlled URLs, deserialization).

## Security

Report vulnerabilities through [GitHub private vulnerability reporting](https://github.com/mrlfarano/myDevToDos/security/advisories/new), not public issues. See [SECURITY.md](SECURITY.md).

## Decisions

Product and architecture choices live in [docs/decisions/](docs/decisions/). If your change depends on an open decision, say so in the issue and link the record.