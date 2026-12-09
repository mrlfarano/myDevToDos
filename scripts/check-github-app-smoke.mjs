#!/usr/bin/env node
/**
 * T1.8 App smoke: mint an installation token from GITHUB_APP_* (does not print the token).
 * Usage: npm run build && node scripts/check-github-app-smoke.mjs
 * Strict: REQUIRE_GITHUB_APP=1 exits 1 when env is unset.
 */
import {
  createInstallationAccessToken,
  readGitHubAppConfigFromEnv,
  servedRepositoryScope,
} from "@mydevtodos/core";

const config = readGitHubAppConfigFromEnv();
if (!config) {
  const msg =
    "check-github-app-smoke: skip (set GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, GITHUB_APP_INSTALLATION_ID)";
  if (process.env.REQUIRE_GITHUB_APP === "1") {
    console.error(msg);
    process.exit(1);
  }
  console.log(msg);
  process.exit(0);
}

// The check asks for the least a read needs, in one repository: GITHUB_REPO names it.
// Without that name no token is issued, and the check says so instead of minting one
// for the whole installation.
const { expiresAt } = await createInstallationAccessToken(config, {
  permissions: { contents: "read" },
  ...servedRepositoryScope(),
});
console.log(`check-github-app-smoke: ok (installation token minted, expires ${expiresAt})`);
