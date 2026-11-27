// Authentication policy constants (plan.md §10.1). One place, so tests, docs and later phases agree.

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_S = 24 * 60 * 60;

export const SESSION_POLICY = {
  /** Every session: 7-day rolling expiry (seconds, Better Auth `session.expiresIn`). */
  expiresInSec: 7 * DAY_S,
  /** Extend the expiry at most once a day when the session is used (`session.updateAge`). */
  updateAgeSec: DAY_S,
  /** Sessions of users holding an active admin grant: hard cap from sign-in (plan.md §10.1). */
  adminAbsoluteMs: 12 * HOUR_MS,
  /** …and maximum inactivity. */
  adminIdleMs: 2 * HOUR_MS,
} as const;

export const PASSWORD_POLICY = {
  /** plan.md §10.1 item 1. */
  minLength: 10,
  /** Better Auth default; bounds scrypt work per request. */
  maxLength: 128,
} as const;

/** Display name; also the default TOTP issuer shown in authenticator apps. */
export const AUTH_APP_NAME = "Campus MSOT";

/**
 * Better Auth endpoints this product never uses. Disabled so they are not attack surface
 * (each returns 404). Paths verified against better-auth 1.7.28 (`createAuthEndpoint` names).
 * A later phase that needs one removes it here in the same change (e.g. Phase 12 GitHub linking
 * may need `/link-social`).
 */
export const DISABLED_AUTH_PATHS = [
  // Profile and account changes go through our own audited server actions (Phases 6 and 10).
  "/update-user",
  "/change-email",
  "/delete-user",
  "/delete-user/callback",
  // No social or OAuth sign-in (SSO is conditional, OQ-02c).
  "/sign-in/social",
  "/callback/:id",
  "/link-social",
  "/unlink-account",
  "/get-access-token",
  "/refresh-token",
  "/account-info",
  // Emails are verified by roster activation (Phase 6), not by Better Auth's verification mail.
  "/send-verification-email",
  "/verify-email",
  // Session fields are server-managed.
  "/update-session",
  // Second factor is TOTP only (plan.md §10.1 item 4); no email/SMS one-time codes.
  "/two-factor/send-otp",
  "/two-factor/verify-otp",
] as const;
