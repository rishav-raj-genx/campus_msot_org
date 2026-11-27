// The Better Auth server instance (plan.md §10.1, ADR-0003). Built against better-auth 1.7.28; every
// option name below was checked in that version's types (`@better-auth/core` BetterAuthOptions,
// `better-auth/plugins/two-factor`, `better-auth/adapters/drizzle`, `better-auth/next-js`).
import { createHmac } from "node:crypto";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { eq } from "drizzle-orm";

import { AUTH_SECRET_MIN_LENGTH, loadServerEnv } from "@campus-msot/config/env";
import { getDb, newId, schema, type Executor } from "@campus-msot/db";

import { createLogger, redact, type Logger } from "../log";
import { AUTH_APP_NAME, DISABLED_AUTH_PATHS, PASSWORD_POLICY, SESSION_POLICY } from "./policy";

export interface CreateAuthOptions {
  /** Database (or transaction, in tests) Better Auth reads and writes. */
  db: Executor;
  /** BETTER_AUTH_SECRET. Required; Better Auth's built-in fallback secret is never used. */
  secret: string;
  /** Public origin of the web app (APP_BASE_URL). The only trusted origin. */
  baseURL: string;
  /** `production` turns on Secure cookies with the `__Secure-` prefix. */
  nodeEnv: "development" | "test" | "production";
  /**
   * Add Better Auth's `nextCookies()` plugin so `auth.api.*` calls made from Server Actions set
   * cookies through `next/headers`. Only the Next.js app sets this (the plugin imports Next).
   */
  nextJs?: boolean;
  logger?: Logger;
}

export class AuthConfigError extends Error {
  override name = "AuthConfigError";
}

/** HMAC-SHA256 of the client IP, keyed with the auth secret (plan.md §9.4 stores an IP hash). */
export function hashIpAddress(secret: string, ip: string): string {
  return createHmac("sha256", secret).update(`ip:${ip}`).digest("hex").slice(0, 32);
}

function betterAuthLogger(logger: Logger) {
  return {
    level: "warn" as const,
    log(level: "debug" | "info" | "warn" | "error", message: string, ...args: unknown[]) {
      // Errors keep only name and message; everything else goes through the secret redactor.
      const details = args.map((arg) =>
        arg instanceof Error ? { name: arg.name, message: arg.message } : redact(arg),
      );
      logger[level]({ details }, `better-auth: ${message}`);
    },
  };
}

export function createAuth(options: CreateAuthOptions) {
  const { db, secret, baseURL, nodeEnv } = options;
  if (!secret || secret.length < AUTH_SECRET_MIN_LENGTH) {
    throw new AuthConfigError(
      `BETTER_AUTH_SECRET is missing or shorter than ${AUTH_SECRET_MIN_LENGTH} characters. ` +
        "Generate one with `openssl rand -base64 32` and set it in .env (never commit it).",
    );
  }
  const logger = options.logger ?? createLogger({ name: "auth", level: "info" });
  const production = nodeEnv === "production";

  return betterAuth({
    appName: AUTH_APP_NAME,
    baseURL,
    basePath: "/api/auth",
    secret,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        twoFactor: schema.twoFactor,
      },
    }),
    // G15: never send usage data to Better Auth's telemetry endpoint (also refused in the env loader).
    telemetry: { enabled: false },
    logger: betterAuthLogger(logger),

    emailAndPassword: {
      enabled: true,
      // P4-AC-1: no public sign-up. Accounts come only from roster activation (Phase 6), staff
      // invitations (Phase 7) and the bootstrap CLI. `/sign-up/email` returns 400
      // EMAIL_PASSWORD_SIGN_UP_DISABLED (also for server-side `auth.api.signUpEmail`).
      disableSignUp: true,
      minPasswordLength: PASSWORD_POLICY.minLength,
      maxPasswordLength: PASSWORD_POLICY.maxLength,
      // Hashing: Better Auth's default scrypt (plan.md §10.1 item 1; decision recorded in Phase 4).
    },

    user: {
      additionalFields: {
        status: {
          type: ["active", "disabled"],
          required: false,
          defaultValue: "active",
          input: false,
        },
      },
    },

    session: {
      expiresIn: SESSION_POLICY.expiresInSec,
      updateAge: SESSION_POLICY.updateAgeSec,
      // Database sessions only: no cookie cache, so a revoked session ends on its next request.
      cookieCache: { enabled: false },
      additionalFields: {
        lastActiveAt: {
          type: "date",
          required: false,
          input: false,
          defaultValue: () => new Date(),
        },
      },
    },

    account: {
      accountLinking: { enabled: false },
    },

    verification: {
      // Password-reset (and other) verification identifiers are stored as hashes, not plaintext.
      storeIdentifier: "hashed",
    },

    advanced: {
      // P4-AC-3: `Secure` and the `__Secure-` prefix in production. HttpOnly, SameSite=Lax and
      // Path=/ are Better Auth's defaults for every auth cookie (asserted in tests).
      useSecureCookies: production,
      cookiePrefix: "msot",
      database: {
        // UUID v7 primary keys, generated in the app like every other table (plan.md §9.1).
        generateId: () => newId(),
      },
    },

    disabledPaths: [...DISABLED_AUTH_PATHS],

    databaseHooks: {
      session: {
        create: {
          async before(session) {
            // A disabled account never gets a session, whatever the sign-in method.
            const [owner] = await db
              .select({ status: schema.user.status })
              .from(schema.user)
              .where(eq(schema.user.id, session.userId))
              .limit(1);
            if (!owner || owner.status !== "active") return false;
            const ip = typeof session.ipAddress === "string" ? session.ipAddress : "";
            return {
              data: {
                ...session,
                ipAddress: ip ? hashIpAddress(secret, ip) : null,
              },
            };
          },
        },
      },
    },

    plugins: [
      twoFactor({ issuer: AUTH_APP_NAME }),
      // Must stay last (Better Auth warns otherwise).
      ...(options.nextJs ? [nextCookies()] : []),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

let runtimeAuth: Auth | undefined;

/**
 * The process-wide auth instance on the runtime database, configured from the environment.
 * Created on first use, so builds and commands that never authenticate need no secret.
 */
export function getAuth(): Auth {
  if (!runtimeAuth) {
    const env = loadServerEnv();
    runtimeAuth = createAuth({
      db: getDb(),
      secret: env.BETTER_AUTH_SECRET ?? "",
      baseURL: env.APP_BASE_URL,
      nodeEnv: env.NODE_ENV,
      nextJs: true,
      logger: createLogger({ name: "auth", level: env.LOG_LEVEL }),
    });
  }
  return runtimeAuth;
}
