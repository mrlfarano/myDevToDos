# Security policy

## Supported versions

myDevToDos is pre-release software. Security fixes are made on the default branch (`main`) and in the latest release only. The project does not backport fixes to older versions.

Until the threat model in `docs/threat-model.md` is approved, treat every build as unfit for a repository or a model key you cannot afford to lose.

## Report a vulnerability

Please use GitHub's private vulnerability reporting: open **Security → Report a vulnerability** on the repository, or go to
<https://github.com/mrlfarano/myDevToDos/security/advisories/new>.

Do not open a public issue for a security problem, and do not describe a usable exploit in a pull request.

What to expect:

- An acknowledgement within 3 business days.
- An assessment, including whether the report is in scope, within 10 business days.
- A fix or a documented mitigation in the next release, or a dated plan when the fix needs more time.
- Coordinated disclosure: the reporter is told before a fix is published and credited in the release notes unless they ask not to be.

## In scope

- The control plane, the runner, the gate engine, the web app, the command-line interface, the pipeline file loader and the container images built from this repository.
- The GitHub App and host adapter flows the project implements.
- Anything that lets content from an issue, a repository, a skill or a model output do one of these on a machine running myDevToDos: run a command outside the sandbox the documentation promises, read a credential that was not given to the run, push or merge without the authorization the documentation requires, spend past the configured limits, or pass a gate without the evidence the gate requires.
- Default credentials, tokens or keys left in a release or image.

## Out of scope

- Vulnerabilities in the agent runtimes themselves (Claude Code, Codex and others), in GitHub, or in a model provider. Report those to their vendors.
- Attacks that need administrator access to the host that runs myDevToDos, or a team's choice to grant an agent more permissions than the documentation recommends.
- Third-party MCP servers, skills and pipeline templates a team installs. A way for such a component to escape the limits the documentation describes is in scope.

## Safe harbour

We consider security research that is carried out in good faith, stays on systems the researcher owns or has permission to test, and reports to us first to be welcome and permitted. We will not ask for legal action against a reporter who follows this policy.

## Hardening until the threat model is approved

- Run the product only on a dedicated host or a dedicated server, with a repository you can afford to lose and a model key with a spending cap.
- Keep the runner's egress limited to what the documentation lists.
- Do not connect a repository that contains secrets you would not put in a pull request.
