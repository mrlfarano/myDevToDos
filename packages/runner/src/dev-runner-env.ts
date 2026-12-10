/**
 * The environment of the runner started by `npm run dev` (`scripts/dev-runner.mjs`):
 * everything the shell holds except the operator secret, the enrollment secret of the
 * other role, the GitHub App signing key, the board credential and, outside `gh`
 * publication mode, the control plane's `GITHUB_TOKEN`. A runner registers with its own role's secret (`MDT_RUNNER_ROLE`
 * decides which, implementer by default) and refuses to start without it: falling back
 * to the operator's is for checkouts that predate the split, not for this launcher,
 * which starts the runner process where an agent with shell access could read it.
 */
export type RunnerRole = "implementer" | "reviewer";

export function runnerChildEnv(
  env: NodeJS.ProcessEnv,
  role: RunnerRole = env.MDT_RUNNER_ROLE === "reviewer" ? "reviewer" : "implementer",
): NodeJS.ProcessEnv {
  const {
    MDT_RUNNER_SETUP_TOKEN: operator,
    MDT_REVIEWER_SETUP_TOKEN: reviewer,
    MDT_IMPLEMENTER_SETUP_TOKEN: implementer,
    // Credentials of the control plane that no runner role needs: the GitHub App key
    // (it signs on the control plane; runners get scoped tokens per run) and the
    // board credential. `GITHUB_TOKEN` (the issue-sync credential of a control plane
    // without an App) goes too, unless the operator chose `MDT_PUBLISH_MODE=gh`, where
    // gh and git of this user publish and may need it.
    GITHUB_APP_PRIVATE_KEY: appKey,
    MDT_BOARD_TOKEN: board,
    GITHUB_TOKEN: syncToken,
    ...rest
  } = env;
  void operator;
  void appKey;
  void board;
  if (env.MDT_PUBLISH_MODE === "gh" && syncToken) rest.GITHUB_TOKEN = syncToken;
  if (role === "reviewer") {
    if (!reviewer) {
      throw new Error(
        "MDT_REVIEWER_SETUP_TOKEN is not set: a reviewer runner registers with its own secret (see docs/install.md).",
      );
    }
    return { ...rest, MDT_REVIEWER_SETUP_TOKEN: reviewer };
  }
  if (!implementer) {
    throw new Error(
      "MDT_IMPLEMENTER_SETUP_TOKEN is not set: npm run dev starts the runner with its own registration secret and never with the operator's (MDT_RUNNER_SETUP_TOKEN). Export both, as docs/install.md shows.",
    );
  }
  return { ...rest, MDT_IMPLEMENTER_SETUP_TOKEN: implementer };
}
