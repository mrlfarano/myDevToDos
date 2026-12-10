# 0005. Stack: TypeScript on Node, SQLite, an event ledger

- **Decision:** D-5
- **Status:** Decided
- **Date:** 2026-12-08
- **Owner:** Luis Arano
- **Blocks:** T0.3

## Context

The product must install with one command on a server or a developer machine that the team controls, restart without losing a run, and let a run wait days for a person without holding compute. The agent runtimes are command-line programs that the runner starts, so the language does not constrain which runtimes are supported. R0.6 compares durable-orchestration options; this record chooses the base and leaves R0.6 to measure it.

## Options

1. TypeScript on Node, SQLite, an append-only event table with a hand-rolled state machine (R0.6 option 3).
2. Go, PostgreSQL, a dedicated workflow engine (R0.6 option 1).
3. Python, PostgreSQL, a database-backed job queue (R0.6 option 2).

## Decision

Option 1.

- **Language and runtime:** TypeScript, ES modules, Node 22.19 or later (`engines.node: ">=22.19"`). CI runs on Node 22 and 24; the container image uses Node 24.
- **Packages:** npm workspaces in one repository. One package per deployable (control plane, runner, web app, command-line interface) and one per shared library (protocol, pipeline schema, storage).
- **Control plane:** Fastify with `@fastify/static` serving the web app; schemas with zod, which also produces the JSON Schema for `mydevtodos.yaml` and for the API; `yaml` with `parseDocument` for errors that carry a line number.
- **Storage:** SQLite through the built-in `node:sqlite` module, used only inside one storage package so that a PostgreSQL implementation can be added for larger installs. Identifiers are text, timestamps are ISO strings written by the application, and the SQL avoids SQLite-only features.
- **Web app:** React 19 and Vite; Vitest for tests; Biome for formatting and linting; esbuild bundles each deployable; `tsx` runs TypeScript in development.
- **Durable runs:** an append-only event table, state changes inside SQLite transactions, a lease and heartbeat protocol between control plane and runner, and a sweeper that resumes or fails runs whose lease expired. R0.6 measures restart and resume with this design before T1.5 is built.

## Consequences

- `node:sqlite` prints an experimental-feature warning on Node 22 and its API may change; the storage package is the only place that sees it, and its tests run on both Node versions.
- One container plus one volume is enough for an install; no message broker or separate database in the default setup.
- Contributors from the agent-tool ecosystem find a familiar stack.
- A dedicated workflow engine stays possible behind the ledger's interface if R0.6 shows the hand-rolled machine is not enough.

## Revisit when

R0.6 reports restart-and-resume failures, or an install outgrows a single node before v1.
