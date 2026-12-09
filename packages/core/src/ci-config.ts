/**
 * The check names the operator requires, exactly, from `MDT_REQUIRED_CI_CHECKS`
 * (comma-separated); `null` when none are configured, in which case CI is never a
 * success. With a list every named check must be present and successful, and a
 * matrix member or job that was never created keeps the result pending.
 */
export function configuredRequiredCiChecks(): string[] | null {
  const raw = process.env.MDT_REQUIRED_CI_CHECKS?.trim();
  if (!raw) return null;
  const names = raw
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
  return names.length > 0 ? names : null;
}
