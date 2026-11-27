import { describe, expect, it } from "vitest";

import { EnvValidationError, loadPublicEnv, loadServerEnv } from "./index";

const productionEnv = {
  NODE_ENV: "production",
  APP_BASE_URL: "https://campus.example.test",
  DATABASE_URL: "postgres://app:pw-app-1234@db.example.test:5432/msot",
  DATABASE_URL_MIGRATOR: "postgresql://owner:pw-owner-5678@db.example.test:5432/msot",
  BETTER_AUTH_SECRET: "x".repeat(32),
};

function captureError(fn: () => unknown): EnvValidationError {
  try {
    fn();
  } catch (error) {
    if (error instanceof EnvValidationError) return error;
    throw error;
  }
  throw new Error("expected an EnvValidationError");
}

describe("loadServerEnv: valid input", () => {
  it("applies dev defaults when nothing is set", () => {
    const env = loadServerEnv({});
    expect(env).toEqual({
      NODE_ENV: "development",
      APP_BASE_URL: "http://localhost:3000",
      DATABASE_URL: undefined,
      DATABASE_URL_MIGRATOR: undefined,
      TEST_DATABASE_URL: undefined,
      TEST_DATABASE_URL_MIGRATOR: undefined,
      LOG_LEVEL: "info",
      ENABLE_DEV_ROUTES: false,
      CRON_TIMEZONE: "Asia/Kolkata",
      BETTER_AUTH_SECRET: undefined,
      SMTP_HOST: undefined,
      SMTP_PORT: undefined,
      SMTP_USER: undefined,
      SMTP_PASSWORD: undefined,
      MAIL_FROM: undefined,
    });
  });

  it("parses a complete production configuration", () => {
    const env = loadServerEnv({
      ...productionEnv,
      LOG_LEVEL: "warn",
      CRON_TIMEZONE: "UTC",
      SMTP_HOST: "smtp.example.test",
      SMTP_PORT: "587",
      SMTP_USER: "mailer",
      SMTP_PASSWORD: "smtp-password",
      MAIL_FROM: "Campus MSOT <no-reply@example.test>",
    });
    expect(env.NODE_ENV).toBe("production");
    expect(env.APP_BASE_URL).toBe("https://campus.example.test");
    expect(env.LOG_LEVEL).toBe("warn");
    expect(env.CRON_TIMEZONE).toBe("UTC");
    expect(env.ENABLE_DEV_ROUTES).toBe(false);
    expect(env.SMTP_HOST).toBe("smtp.example.test");
    expect(env.SMTP_PORT).toBe(587);
    expect(env.MAIL_FROM).toBe("Campus MSOT <no-reply@example.test>");
  });

  it("treats empty strings as unset and parses boolean flags", () => {
    const env = loadServerEnv({
      LOG_LEVEL: "",
      DATABASE_URL: "",
      ENABLE_DEV_ROUTES: "true",
      SMTP_PORT: "",
      MAIL_FROM: "",
    });
    expect(env.LOG_LEVEL).toBe("info");
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.ENABLE_DEV_ROUTES).toBe(true);
    expect(env.SMTP_PORT).toBeUndefined();
    expect(env.MAIL_FROM).toBeUndefined();
  });
});

describe("loadServerEnv: missing variables", () => {
  it("lists every variable that production requires, by name", () => {
    const error = captureError(() => loadServerEnv({ NODE_ENV: "production" }));
    expect(error.missing).toEqual([
      "APP_BASE_URL",
      "BETTER_AUTH_SECRET",
      "DATABASE_URL",
      "DATABASE_URL_MIGRATOR",
    ]);
    expect(error.invalid).toEqual([]);
    expect(error.message).toContain("Missing: APP_BASE_URL, BETTER_AUTH_SECRET, DATABASE_URL");
  });

  it("reports only what is actually missing", () => {
    const { DATABASE_URL_MIGRATOR: _omit, ...partial } = productionEnv;
    const error = captureError(() => loadServerEnv(partial));
    expect(error.missing).toEqual(["DATABASE_URL_MIGRATOR"]);
  });
});

describe("loadServerEnv: invalid values", () => {
  it("rejects malformed values with a reason per variable", () => {
    const error = captureError(() =>
      loadServerEnv({
        NODE_ENV: "staging",
        LOG_LEVEL: "verbose",
        DATABASE_URL: "mysql://u:p@h/db",
        APP_BASE_URL: "not a url",
        ENABLE_DEV_ROUTES: "yes",
        CRON_TIMEZONE: "Mars/Olympus",
        SMTP_PORT: "99999",
      }),
    );
    expect(error.missing).toEqual([]);
    expect(error.invalid.map((v) => v.name)).toEqual([
      "APP_BASE_URL",
      "CRON_TIMEZONE",
      "DATABASE_URL",
      "ENABLE_DEV_ROUTES",
      "LOG_LEVEL",
      "NODE_ENV",
      "SMTP_PORT",
    ]);
    expect(error.message).toContain("Invalid: LOG_LEVEL (must be one of: fatal, error");
    expect(error.message).toContain("Invalid: CRON_TIMEZONE (must be a valid IANA time zone");
  });

  it("refuses ENABLE_DEV_ROUTES in production", () => {
    const error = captureError(() =>
      loadServerEnv({ ...productionEnv, ENABLE_DEV_ROUTES: "true" }),
    );
    expect(error.invalid).toEqual([
      { name: "ENABLE_DEV_ROUTES", reason: "must not be enabled in production" },
    ]);
  });

  it("rejects a short BETTER_AUTH_SECRET without echoing it", () => {
    const error = captureError(() => loadServerEnv({ BETTER_AUTH_SECRET: "tooShortSecret" }));
    expect(error.invalid.map((v) => v.name)).toEqual(["BETTER_AUTH_SECRET"]);
    expect(error.message).not.toContain("tooShortSecret");
  });

  it("refuses Better Auth telemetry (G15) and keeps the flags out of the parsed result", () => {
    const error = captureError(() =>
      loadServerEnv({
        BETTER_AUTH_TELEMETRY: "true",
        BETTER_AUTH_TELEMETRY_ENDPOINT: "https://telemetry.example.test",
      }),
    );
    expect(error.invalid.map((v) => v.name)).toEqual([
      "BETTER_AUTH_TELEMETRY",
      "BETTER_AUTH_TELEMETRY_ENDPOINT",
    ]);
    const env = loadServerEnv({ BETTER_AUTH_TELEMETRY: "false" });
    expect(env).not.toHaveProperty("BETTER_AUTH_TELEMETRY");
  });

  it("never echoes a value in the error message", () => {
    const secretish = "postgres-but-not-really://user:SuperSecret123@host/db";
    const error = captureError(() => loadServerEnv({ DATABASE_URL: secretish }));
    expect(error.invalid.map((v) => v.name)).toEqual(["DATABASE_URL"]);
    expect(error.message).not.toContain("SuperSecret123");
    expect(JSON.stringify(error)).not.toContain("SuperSecret123");
  });
});

describe("loadPublicEnv", () => {
  it("never exposes server variables to the browser config", () => {
    const env = loadPublicEnv({ ...productionEnv, TEST_DATABASE_URL: "postgres://x@y/z_test" });
    expect(env).toEqual({});
  });
});
