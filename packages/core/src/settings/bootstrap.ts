import { seedProdBootstrap } from "@campus-msot/db/seed";

import { settingDefaults } from "./registry";

import type { Executor } from "@campus-msot/db";

/**
 * Production bootstrap: insert every registry default that has no row yet. Settings only; never
 * users, students, campuses or domains. Existing values are kept.
 */
export function bootstrapSettings(db: Executor) {
  return seedProdBootstrap(db, { settings: settingDefaults() });
}
