import { z } from "zod";

import { formatEnvError, type EnvSource, EnvValidationError } from "./errors";

/** Treat empty strings (e.g. `FOO=` in a .env file) as "not set". */
const optionalString = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const portNumber = z
  .string()
  .regex(/^\d+$/, "must be a TCP port number (1–65535)")
  .transform((value) => Number(value))
  .pipe(z.number().int().min(1).max(65535));

const postgresUrl = z
  .string()
  .refine(
    (value) => /^postgres(ql)?:\/\//.test(value),
    "must be a postgres:// or postgresql:// URL",
  );

const booleanFlag = z
  .enum(["true", "false", "1", "0"], { error: 'must be "true" or "false"' })
  .transform((value) => value === "true" || value === "1");

const ianaTimeZone = z.string().refine((value) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, "must be a valid IANA time zone (e.g. Asia/Kolkata)");

export const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

/**
 * Variables that may be omitted in `development` and `test` but are REQUIRED in `production`.
 * Later phases tighten this list as features start to depend on them.
 */
export const REQUIRED_IN_PRODUCTION = [
  "APP_BASE_URL",
  "DATABASE_URL",
  "DATABASE_URL_MIGRATOR",
  "BETTER_AUTH_SECRET",
] as const;

/** Minimum length of BETTER_AUTH_SECRET (e.g. `openssl rand -base64 32` gives 44 characters). */
export const AUTH_SECRET_MIN_LENGTH = 32;

/** Server-only configuration. Never import the parsed result into client components. */
export const serverEnvSchema = z
  .object({
    NODE_ENV: optionalString(z.enum(["development", "test", "production"])).default("development"),
    /** Public base URL of the web app. Optional in dev/test (defaults to http://localhost:3000). */
    APP_BASE_URL: optionalString(z.url({ protocol: /^https?$/ })),
    /**
     * Runtime DB connection as the least-privilege `campus_app` role. Required in production; in
     * dev/test it is checked when a DB connection is first opened (`@campus-msot/db`), so commands
     * that never touch the DB (lint, build, unit tests) work without it.
     */
    DATABASE_URL: optionalString(postgresUrl),
    /** Migration-only DB connection as the `campus_owner` role. Never used by the running app. */
    DATABASE_URL_MIGRATOR: optionalString(postgresUrl),
    /** Integration-test database as `campus_app` (must be a disposable `_test` database). */
    TEST_DATABASE_URL: optionalString(postgresUrl),
    /** Owner (`campus_owner`) connection to the same test database; used to migrate it. */
    TEST_DATABASE_URL_MIGRATOR: optionalString(postgresUrl),
    LOG_LEVEL: optionalString(z.enum(LOG_LEVELS)).default("info"),
    /** Enables development-only routes such as the component gallery. Refused in production. */
    ENABLE_DEV_ROUTES: optionalString(booleanFlag).default(false),
    /** Time zone for scheduled jobs. */
    CRON_TIMEZONE: optionalString(ianaTimeZone).default("Asia/Kolkata"),
    /**
     * Better Auth signing/encryption secret. Required in production; in dev/test it is checked when
     * the auth instance is first built (`@campus-msot/core/auth`), so commands that never touch auth
     * work without it. Better Auth's own built-in fallback secret is never used.
     */
    BETTER_AUTH_SECRET: optionalString(
      z.string().min(AUTH_SECRET_MIN_LENGTH, {
        error: `must be at least ${AUTH_SECRET_MIN_LENGTH} characters (openssl rand -base64 32)`,
      }),
    ),
    /**
     * Better Auth reads these two itself and would send usage telemetry to an external endpoint
     * (G15: no project data to third parties). Accepted only when unset or false.
     */
    BETTER_AUTH_TELEMETRY: optionalString(
      z.enum(["false", "0"], { error: "must be unset or false (telemetry is not allowed)" }),
    ),
    BETTER_AUTH_TELEMETRY_ENDPOINT: optionalString(
      z.never({ error: "must not be set (telemetry is not allowed)" }),
    ),
    /** SMTP transport configuration (Mailpit locally; production provider in Phase 25). */
    SMTP_HOST: optionalString(z.string().trim().min(1)),
    SMTP_PORT: optionalString(portNumber),
    SMTP_USER: optionalString(z.string().min(1)),
    SMTP_PASSWORD: optionalString(z.string().min(1)),
    MAIL_FROM: optionalString(z.string().trim().min(1)),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") return;
    for (const name of REQUIRED_IN_PRODUCTION) {
      if (env[name] === undefined) {
        ctx.addIssue({ code: "custom", path: [name], message: "required in production" });
      }
    }
    if (env.ENABLE_DEV_ROUTES) {
      ctx.addIssue({
        code: "custom",
        path: ["ENABLE_DEV_ROUTES"],
        message: "must not be enabled in production",
      });
    }
  })
  .transform(
    ({ BETTER_AUTH_TELEMETRY: _telemetry, BETTER_AUTH_TELEMETRY_ENDPOINT: _endpoint, ...env }) => ({
      ...env,
      APP_BASE_URL: env.APP_BASE_URL ?? "http://localhost:3000",
    }),
  );

export type ServerEnv = z.output<typeof serverEnvSchema>;

/**
 * Parse and validate server configuration. Throws {@link EnvValidationError}, whose message lists
 * variable NAMES only (never values), so it is safe to print.
 */
export function loadServerEnv(source: EnvSource = process.env): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) throw formatEnvError("server", result.error, source);
  return result.data;
}

export { EnvValidationError };
