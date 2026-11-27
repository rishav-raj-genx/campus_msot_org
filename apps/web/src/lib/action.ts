import { revalidateTag } from "next/cache";
import { headers } from "next/headers";

import {
  action,
  type ActionConfig,
  type ActionHandlerArgs,
  type ActionRuntimeDeps,
} from "@campus-msot/core/authz";

import type { z } from "zod";

/**
 * Web-bound Server Action wrapper: binds Next.js `headers()` and `revalidateTag()` into
 * `@campus-msot/core/authz`'s `action()`.
 */
export function webAction<TSchema extends z.ZodType, TPolicyContext, TResult>(
  config: ActionConfig<z.output<TSchema>, TPolicyContext, TResult>,
  zodSchema: TSchema,
  handler: (args: ActionHandlerArgs<z.output<TSchema>, TPolicyContext>) => Promise<TResult>,
  defaultDeps: ActionRuntimeDeps = {},
): (rawInput: unknown, overrideDeps?: ActionRuntimeDeps) => Promise<TResult> {
  const bound = action(config, zodSchema, handler, {
    revalidateTag,
    ...defaultDeps,
  });

  return async (rawInput: unknown, overrideDeps: ActionRuntimeDeps = {}) => {
    const reqHeaders = overrideDeps.headers ?? defaultDeps.headers ?? (await headers());
    return bound(rawInput, { headers: reqHeaders, ...overrideDeps });
  };
}
