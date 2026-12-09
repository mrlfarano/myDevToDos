/**
 * What an agent process may see of the runner's environment (T1.11). The runner process
 * holds the GitHub App private key and the setup tokens; an agent with shell access on
 * the same host must not read them out of its own environment. Model credentials and
 * the settings Claude Code needs stay; everything else is dropped.
 */
const AGENT_ENV_ALLOWLIST = [
  /^PATH$/,
  /^HOME$/,
  /^USER$/,
  /^LOGNAME$/,
  /^SHELL$/,
  /^(LANG|LC_.*)$/,
  /^TERM$/,
  /^COLORTERM$/,
  /^(TMPDIR|TEMP|TMP)$/,
  /^XDG_.*$/,
  /^(NO_COLOR|CI)$/,
  /^ANTHROPIC_(API_KEY|AUTH_TOKEN|BASE_URL)$/,
  /^CLAUDE_CODE_.*$/,
  /^CLAUDE_CONFIG_DIR$/,
  /^HTTPS?_PROXY$/i,
  /^NO_PROXY$/i,
  // Deliberately absent: the SSH agent socket and every GIT_* variable of the runner's
  // own environment. An agent works on a checkout the runner prepared; it never needs a
  // credential to reach GitHub, and inheriting one would let it push or read elsewhere.
];

export function buildAgentEnv(
  base: NodeJS.ProcessEnv,
  extra: Record<string, string> = {},
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(base)) {
    if (value !== undefined && AGENT_ENV_ALLOWLIST.some((pattern) => pattern.test(key))) {
      env[key] = value;
    }
  }
  return { ...env, ...extra };
}
