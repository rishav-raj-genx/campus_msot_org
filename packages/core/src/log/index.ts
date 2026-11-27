import {
  pino,
  type Bindings,
  type ChildLoggerOptions,
  type DestinationStream,
  type Level,
  type Logger,
} from "pino";

export type { Logger } from "pino";

/**
 * Key fragments whose values are never logged. Matching is case-insensitive and by substring, so
 * `accessToken`, `client_secret`, `Set-Cookie`, `Authorization` and `passwordHash` are all caught.
 */
export const REDACTED_KEY_FRAGMENTS = [
  "password",
  "token",
  "secret",
  "authorization",
  "cookie",
] as const;

export const REDACTED = "[REDACTED]";

const MAX_DEPTH = 8;

export function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  return REDACTED_KEY_FRAGMENTS.some((fragment) => lower.includes(fragment));
}

/** Deep-copies `value`, replacing the values of sensitive keys. Handles arrays and cycles. */
export function redact(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return value;
  if (seen.has(value)) return "[Circular]";
  if (depth >= MAX_DEPTH) return "[Truncated]";
  seen.add(value);

  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1, seen));

  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value)) {
    out[key] = isSensitiveKey(key) ? REDACTED : redact(inner, depth + 1, seen);
  }
  return out;
}

export interface CreateLoggerOptions {
  /** Component name, e.g. "web" or "worker". */
  name: string;
  level?: Level | "silent";
  /** Defaults to stdout. Tests pass an in-memory stream. */
  destination?: DestinationStream;
}

/** Structured JSON logger with secret redaction applied to every log object and child binding. */
export function createLogger({ name, level = "info", destination }: CreateLoggerOptions): Logger {
  const options = {
    name,
    level,
    base: { name },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level: (label: string) => ({ level: label }),
      bindings: (bindings: Record<string, unknown>) => redact(bindings) as Record<string, unknown>,
      log: (object: Record<string, unknown>) => redact(object) as Record<string, unknown>,
    },
  };
  return redactChildBindings(destination ? pino(options, destination) : pino(options));
}

/**
 * pino does not pass child-logger bindings through `formatters.bindings`, so bindings are redacted
 * here, when each child (and grandchild) is created.
 */
type ChildFn = (bindings: Bindings, options?: ChildLoggerOptions) => Logger;

function redactChildBindings(logger: Logger, pinoChild?: ChildFn): Logger {
  // pino creates children with Object.create(parent), so each child would otherwise inherit its
  // parent's override. Keep pino's original method and call it with the right `this` at every level.
  // eslint-disable-next-line @typescript-eslint/unbound-method -- deliberately unbound: always invoked via .call() with an explicit `this` below.
  const original: ChildFn = pinoChild ?? logger.child;
  const child: ChildFn = (bindings, options) =>
    redactChildBindings(original.call(logger, redact(bindings) as Bindings, options), original);
  logger.child = child as unknown as Logger["child"];
  return logger;
}
