/**
 * The environment of the runner started by `npm run dev` (`scripts/dev-runner.mjs`):
 * everything the shell holds except the operator secret. The runner registers with
 * the implementer's secret and refuses to start without it: falling back to the
 * operator's is for checkouts that predate the split, not for this launcher, which
 * starts the runner process where an agent with shell access could read it.
 */
export function runnerChildEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const { MDT_RUNNER_SETUP_TOKEN: operator, ...rest } = env;
  void operator;
  if (!rest.MDT_IMPLEMENTER_SETUP_TOKEN) {
    throw new Error(
      "MDT_IMPLEMENTER_SETUP_TOKEN is not set: npm run dev starts the runner with its own registration secret and never with the operator's (MDT_RUNNER_SETUP_TOKEN). Export both, as docs/install.md shows.",
    );
  }
  return rest;
}
