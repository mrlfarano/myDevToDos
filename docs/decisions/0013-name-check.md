# 0013. Name and positioning check

- **Decision:** D-12
- **Status:** Open
- **Date:** 2026-12-08
- **Owner:** Luis Arano
- **Blocks:** package publishing

## Context

The project is named myDevToDos and is positioned for teams. The name reads as a personal to-do tool. A name is costly to change after packages, images and documentation carry it.

## What was checked on 2026-12-08

- npm: `mydevtodos` not registered.
- PyPI: `mydevtodos` not registered.
- Docker Hub: no repository named `mydevtodos`.
- GitHub: no user or organization named `mydevtodos`; only the project's own repository matches.
- Domains: `mydevtodos.com`, `mydevtodos.dev` and `mydevtodos.org` are unregistered; `mydevtodos.io` could not be checked.
- The GitHub Pages site is live at `https://mrlfarano.github.io/myDevToDos/`.

## Options

Keep the name and explain the positioning in the first line of the README and the site, or rename before the first package is published.

## Decision

Open. The default is to keep the name. Nothing is published to a package registry or image registry until this is closed.

## What closes it

Keep: reserve the GitHub organization or user name, the Docker Hub namespace and a domain, then publish with the first release. Rename: record the new name here before any publish.

## Revisit when

Before the first release that publishes a package or image.
