/**
 * Authorization Matrix specification (Prompt 5.5, plan.md §10.3, §17.1).
 * Every registered Server Action / Route Handler (`ACTION_REGISTRY`) and every route in
 * `ROUTE_MANIFEST` MUST have a row here. Missing rows fail `pnpm test:authz`.
 */
import type { Audience, Module } from "@campus-msot/core/authz";
import type { AuthzFixtureId } from "@campus-msot/core/authz/testing";

export type MatrixOutcome = "allow" | "deny" | "404" | "redirect_login" | "redirect_practice";

export interface AuthzMatrixRow {
  readonly key: string;
  readonly kind: "action" | "route";
  readonly module: Module;
  readonly outcomes: Readonly<Record<AuthzFixtureId, MatrixOutcome>>;
  /** Keys that MUST NEVER appear in returned payloads for each audience. */
  readonly forbiddenKeys?: Readonly<Partial<Record<Audience, readonly string[]>>>;
  readonly notes?: string;
}

function outcomesForAll(outcome: MatrixOutcome): Readonly<Record<AuthzFixtureId, MatrixOutcome>> {
  return {
    anon: outcome,
    stuG1: outcome,
    stuG2: outcome,
    stuG3: outcome,
    stuJ1: outcome,
    caG: outcome,
    presG: outcome,
    caJ: outcome,
    sa: outcome,
  };
}

const PUBLIC_ALLOW_ALL = outcomesForAll("allow");
const RESERVED_PRACTICE_REDIRECT_ALL = outcomesForAll("redirect_practice");

const AUTH_REQUIRED_ACTION_OUTCOMES: Readonly<Record<AuthzFixtureId, MatrixOutcome>> = {
  anon: "deny",
  stuG1: "allow",
  stuG2: "allow",
  stuG3: "allow",
  stuJ1: "allow",
  caG: "allow",
  presG: "allow",
  caJ: "allow",
  sa: "allow",
};

const CAMPUS_PUBLIC_FORBIDDEN_KEYS: readonly string[] = [
  "settings",
  "status",
  "createdAt",
  "updatedAt",
  "rollNo",
  "officialEmail",
  "phone",
  "userId",
  "resumeUrl",
  "deactivationReason",
];

const PUBLIC_API_FORBIDDEN_KEYS: readonly string[] = [
  "databaseUrl",
  "secret",
  "env",
  "password",
  "passwordHash",
  "backupCodes",
  "settings",
  "rollNo",
  "phone",
];

const ME_API_AUTHENTICATED_FORBIDDEN_KEYS: readonly string[] = [
  "password",
  "passwordHash",
  "secret",
  "backupCodes",
  "settings",
  "rollNo",
  "phone",
  "officialEmail",
  "resumeUrl",
  "deactivationReason",
  "privateNote",
];

export const AUTHZ_MATRIX: readonly AuthzMatrixRow[] = [
  // ── Public informational routes ────────────────────────────────────────────────────────────────
  { key: "route.public.home", kind: "route", module: "public", outcomes: PUBLIC_ALLOW_ALL },
  {
    key: "route.public.campus",
    kind: "route",
    module: "campus_public",
    outcomes: PUBLIC_ALLOW_ALL,
    forbiddenKeys: {
      anonymous: CAMPUS_PUBLIC_FORBIDDEN_KEYS,
      members: CAMPUS_PUBLIC_FORBIDDEN_KEYS,
      campus_admin_student: CAMPUS_PUBLIC_FORBIDDEN_KEYS,
      campus_admin_staff: CAMPUS_PUBLIC_FORBIDDEN_KEYS,
      super_admin: CAMPUS_PUBLIC_FORBIDDEN_KEYS,
    },
    notes: "Active campus public projector only; inactive campuses return 404.",
  },
  { key: "route.public.practice", kind: "route", module: "practice", outcomes: PUBLIC_ALLOW_ALL },
  { key: "route.public.about", kind: "route", module: "public", outcomes: PUBLIC_ALLOW_ALL },
  { key: "route.public.help", kind: "route", module: "public", outcomes: PUBLIC_ALLOW_ALL },
  { key: "route.public.privacy", kind: "route", module: "public", outcomes: PUBLIC_ALLOW_ALL },
  { key: "route.public.terms", kind: "route", module: "public", outcomes: PUBLIC_ALLOW_ALL },

  // ── Public auth flow routes ────────────────────────────────────────────────────────────────────
  { key: "route.auth.activate", kind: "route", module: "activation", outcomes: PUBLIC_ALLOW_ALL },
  {
    key: "route.auth.activate_verify",
    kind: "route",
    module: "activation",
    outcomes: PUBLIC_ALLOW_ALL,
  },
  { key: "route.auth.login", kind: "route", module: "auth", outcomes: PUBLIC_ALLOW_ALL },
  { key: "route.auth.forgot_password", kind: "route", module: "auth", outcomes: PUBLIC_ALLOW_ALL },
  { key: "route.auth.reset_password", kind: "route", module: "auth", outcomes: PUBLIC_ALLOW_ALL },
  { key: "route.auth.set_password", kind: "route", module: "auth", outcomes: PUBLIC_ALLOW_ALL },
  { key: "route.auth.mfa_setup", kind: "route", module: "auth", outcomes: PUBLIC_ALLOW_ALL },
  { key: "route.auth.mfa_verify", kind: "route", module: "auth", outcomes: PUBLIC_ALLOW_ALL },
  { key: "route.auth.reauth", kind: "route", module: "auth", outcomes: PUBLIC_ALLOW_ALL },

  // ── Reserved Interview Practice redirect routes ────────────────────────────────────────────────
  {
    key: "route.practice.reserved_subpath",
    kind: "route",
    module: "practice",
    outcomes: RESERVED_PRACTICE_REDIRECT_ALL,
  },
  {
    key: "route.practice.reserved_ide",
    kind: "route",
    module: "practice",
    outcomes: RESERVED_PRACTICE_REDIRECT_ALL,
  },
  {
    key: "route.practice.reserved_ide_subpath",
    kind: "route",
    module: "practice",
    outcomes: RESERVED_PRACTICE_REDIRECT_ALL,
  },
  {
    key: "route.practice.reserved_mock_tests",
    kind: "route",
    module: "practice",
    outcomes: RESERVED_PRACTICE_REDIRECT_ALL,
  },
  {
    key: "route.practice.reserved_contests",
    kind: "route",
    module: "practice",
    outcomes: RESERVED_PRACTICE_REDIRECT_ALL,
  },
  {
    key: "route.practice.reserved_learn",
    kind: "route",
    module: "practice",
    outcomes: RESERVED_PRACTICE_REDIRECT_ALL,
  },

  // ── Private zones ──────────────────────────────────────────────────────────────────────────────
  {
    key: "route.zone.app",
    kind: "route",
    module: "profile",
    outcomes: {
      anon: "redirect_login",
      stuG1: "allow",
      stuG2: "allow",
      stuG3: "allow",
      stuJ1: "allow",
      caG: "deny",
      presG: "allow", // President is also an active student (CR-09, AC-ROLE-02)
      caJ: "deny",
      sa: "deny",
    },
  },
  {
    key: "route.app.settings",
    kind: "route",
    module: "auth",
    outcomes: {
      anon: "redirect_login",
      stuG1: "allow",
      stuG2: "allow",
      stuG3: "allow",
      stuJ1: "allow",
      caG: "deny",
      presG: "allow",
      caJ: "deny",
      sa: "deny",
    },
    notes: "Own sessions only; another user's session id → 404 (tamper test in the runner).",
  },
  {
    key: "route.zone.admin",
    kind: "route",
    module: "students",
    outcomes: {
      anon: "redirect_login",
      stuG1: "deny",
      stuG2: "deny",
      stuG3: "deny",
      stuJ1: "deny",
      caG: "allow",
      presG: "allow",
      caJ: "allow",
      sa: "deny",
    },
  },
  {
    key: "route.zone.hq",
    kind: "route",
    module: "tenancy",
    outcomes: {
      anon: "redirect_login",
      stuG1: "deny",
      stuG2: "deny",
      stuG3: "deny",
      stuJ1: "deny",
      caG: "deny",
      presG: "deny",
      caJ: "deny",
      sa: "allow",
    },
  },

  // ── API endpoints ──────────────────────────────────────────────────────────────────────────────
  {
    key: "route.api.health",
    kind: "route",
    module: "public",
    outcomes: PUBLIC_ALLOW_ALL,
    forbiddenKeys: {
      anonymous: PUBLIC_API_FORBIDDEN_KEYS,
      members: PUBLIC_API_FORBIDDEN_KEYS,
      campus_admin_student: PUBLIC_API_FORBIDDEN_KEYS,
      campus_admin_staff: PUBLIC_API_FORBIDDEN_KEYS,
      super_admin: PUBLIC_API_FORBIDDEN_KEYS,
    },
  },
  {
    key: "route.api.auth",
    kind: "route",
    module: "auth",
    outcomes: PUBLIC_ALLOW_ALL,
    forbiddenKeys: {
      anonymous: PUBLIC_API_FORBIDDEN_KEYS,
      members: PUBLIC_API_FORBIDDEN_KEYS,
      campus_admin_student: PUBLIC_API_FORBIDDEN_KEYS,
      campus_admin_staff: PUBLIC_API_FORBIDDEN_KEYS,
      super_admin: PUBLIC_API_FORBIDDEN_KEYS,
    },
  },
  {
    key: "api.me.get",
    kind: "route",
    module: "auth",
    outcomes: AUTH_REQUIRED_ACTION_OUTCOMES,
    forbiddenKeys: {
      anonymous: ["userId", "email", "grants", "student", ...ME_API_AUTHENTICATED_FORBIDDEN_KEYS],
      members: ME_API_AUTHENTICATED_FORBIDDEN_KEYS,
      campus_admin_student: ME_API_AUTHENTICATED_FORBIDDEN_KEYS,
      campus_admin_staff: ME_API_AUTHENTICATED_FORBIDDEN_KEYS,
      super_admin: ME_API_AUTHENTICATED_FORBIDDEN_KEYS,
    },
  },

  // ── Phase 4 Server Actions ─────────────────────────────────────────────────────────────────────
  { key: "auth.login", kind: "action", module: "auth", outcomes: PUBLIC_ALLOW_ALL },
  {
    key: "auth.activation_request",
    kind: "action",
    module: "activation",
    outcomes: PUBLIC_ALLOW_ALL,
  },
  {
    key: "auth.activation_verify",
    kind: "action",
    module: "activation",
    outcomes: PUBLIC_ALLOW_ALL,
  },
  {
    key: "auth.logout",
    kind: "action",
    module: "auth",
    outcomes: AUTH_REQUIRED_ACTION_OUTCOMES,
  },
  { key: "auth.forgot_password", kind: "action", module: "auth", outcomes: PUBLIC_ALLOW_ALL },
  { key: "auth.reset_password", kind: "action", module: "auth", outcomes: PUBLIC_ALLOW_ALL },
  { key: "auth.set_password", kind: "action", module: "auth", outcomes: PUBLIC_ALLOW_ALL },
  {
    key: "auth.mfa_enable",
    kind: "action",
    module: "auth",
    outcomes: AUTH_REQUIRED_ACTION_OUTCOMES,
  },
  {
    key: "auth.mfa_verify_setup",
    kind: "action",
    module: "auth",
    outcomes: AUTH_REQUIRED_ACTION_OUTCOMES,
  },
  { key: "auth.mfa_verify_login", kind: "action", module: "auth", outcomes: PUBLIC_ALLOW_ALL },
  {
    key: "auth.reauth",
    kind: "action",
    module: "auth",
    outcomes: AUTH_REQUIRED_ACTION_OUTCOMES,
  },
  // Phase 6.4 session management: self only (the server-side viewer's user id).
  {
    key: "auth.session_revoke",
    kind: "action",
    module: "auth",
    outcomes: AUTH_REQUIRED_ACTION_OUTCOMES,
    notes: "Foreign or unknown session id → 404 NotFoundError.",
  },
  {
    key: "auth.sessions_revoke_all",
    kind: "action",
    module: "auth",
    outcomes: AUTH_REQUIRED_ACTION_OUTCOMES,
  },
  {
    key: "auth.password_change",
    kind: "action",
    module: "auth",
    outcomes: AUTH_REQUIRED_ACTION_OUTCOMES,
    notes: "Also requires sign-in or /reauth within 15 minutes and the current password.",
  },
] as const;

export interface MatrixCoverageCheckInput {
  readonly registeredActionKeys: readonly string[];
  readonly routeKeys: readonly string[];
  readonly matrix: readonly AuthzMatrixRow[];
}

/** Verify every registered action and every route manifest entry has a unique matrix row. */
export function assertMatrixCoverage(input: MatrixCoverageCheckInput): void {
  const seen = new Map<string, AuthzMatrixRow>();
  const duplicates: string[] = [];

  for (const row of input.matrix) {
    if (seen.has(row.key)) {
      duplicates.push(row.key);
    }
    seen.set(row.key, row);
  }

  const missingActions = input.registeredActionKeys.filter((key) => !seen.has(key));
  const missingRoutes = input.routeKeys.filter((key) => !seen.has(key));

  const problems: string[] = [];
  if (duplicates.length > 0) {
    problems.push(`Duplicate authz.matrix.ts rows: ${duplicates.join(", ")}`);
  }
  if (missingActions.length > 0) {
    problems.push(`Registered actions missing from authz.matrix.ts: ${missingActions.join(", ")}`);
  }
  if (missingRoutes.length > 0) {
    problems.push(`Manifest routes missing from authz.matrix.ts: ${missingRoutes.join(", ")}`);
  }

  if (problems.length > 0) {
    throw new Error(problems.join(" | "));
  }
}
