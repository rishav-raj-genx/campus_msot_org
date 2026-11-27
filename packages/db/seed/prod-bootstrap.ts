/**
 * `seed:prod-bootstrap` writer: inserts settings defaults ONLY (G5, plan.md §9.12, P2-AC-4).
 * Never creates users, students, campuses or email domains. Idempotent and non-destructive: an
 * existing row (e.g. a value HQ already changed) is never overwritten.
 *
 * The default values come from the typed registry in `@campus-msot/core/settings`, which owns the
 * Zod schemas; this package must not import core (core depends on db), so they are passed in.
 * Later phases add scoring config v1 and assessment types here (Phases 15–16).
 */
import { systemSetting } from "../src/schema";

import type { Executor } from "../src/client";

export interface BootstrapInput {
  settings: ReadonlyArray<{ key: string; value: unknown }>;
}

export async function seedProdBootstrap(
  db: Executor,
  input: BootstrapInput,
): Promise<{ settingsInserted: number; settingsKept: number }> {
  if (input.settings.length === 0) return { settingsInserted: 0, settingsKept: 0 };
  const inserted = await db
    .insert(systemSetting)
    .values(input.settings.map(({ key, value }) => ({ key, value })))
    .onConflictDoNothing({ target: systemSetting.key })
    .returning({ key: systemSetting.key });
  return {
    settingsInserted: inserted.length,
    settingsKept: input.settings.length - inserted.length,
  };
}
