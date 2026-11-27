// Loaded into every integration test file (vitest.config.ts `setupFiles`).
import { afterAll } from "vitest";

import { closeTestPools } from "./harness";

afterAll(async () => {
  await closeTestPools();
});
