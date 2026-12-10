import { createHash, timingSafeEqual } from "node:crypto";
import type { Storage } from "@mydevtodos/storage";

/** GitHub keeps a manifest code valid for one hour; the state lives exactly as long. */
export const GITHUB_APP_SETUP_STATE_TTL_MS = 60 * 60 * 1000;

export const GITHUB_APP_SETUP_STATE_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

export function isValidSetupState(state: unknown): state is string {
  return typeof state === "string" && GITHUB_APP_SETUP_STATE_PATTERN.test(state);
}

/**
 * Records the `state` of a GitHub App registration this control plane started
 * (scripts/setup-github-app.sh posts it before the browser opens the form).
 */
export function saveGitHubAppSetupState(
  storage: Storage,
  state: string,
  ttlMs: number = GITHUB_APP_SETUP_STATE_TTL_MS,
  now: number = Date.now(),
): { expiresAt: string } {
  const expiresAt = new Date(now + ttlMs).toISOString();
  storage.db
    .prepare(
      `INSERT INTO github_app_setup_state (id, state, created_at, expires_at)
       VALUES (1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         state = excluded.state, created_at = excluded.created_at, expires_at = excluded.expires_at`,
    )
    .run(state, new Date(now).toISOString(), expiresAt);
  return { expiresAt };
}

export type SetupStateCheck =
  | { ok: true }
  | {
      ok: false;
      reason: "state_missing" | "no_state_recorded" | "state_expired" | "state_mismatch";
    };

function sameState(expected: string, provided: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  return timingSafeEqual(digest(expected), digest(provided));
}

/**
 * Checks the `state` GitHub returned to the callback and forgets it, so a value
 * can be used once. The callback converts a manifest code into credentials, which
 * is why it must only answer a registration this control plane started.
 */
export function consumeGitHubAppSetupState(
  storage: Storage,
  state: string | undefined,
  now: number = Date.now(),
): SetupStateCheck {
  if (!state) return { ok: false, reason: "state_missing" };
  const row = storage.db
    .prepare(`SELECT state, expires_at FROM github_app_setup_state WHERE id = 1`)
    .get() as { state: string; expires_at: string } | undefined;
  if (!row) return { ok: false, reason: "no_state_recorded" };
  if (row.expires_at < new Date(now).toISOString()) {
    storage.db.prepare(`DELETE FROM github_app_setup_state WHERE id = 1`).run();
    return { ok: false, reason: "state_expired" };
  }
  if (!sameState(row.state, state)) return { ok: false, reason: "state_mismatch" };
  storage.db.prepare(`DELETE FROM github_app_setup_state WHERE id = 1`).run();
  return { ok: true };
}
