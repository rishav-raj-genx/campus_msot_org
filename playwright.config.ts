import { defineConfig, devices } from "@playwright/test";

const DEV_PORT = Number(process.env.E2E_PORT ?? 3100);
const PROD_PORT = Number(process.env.E2E_PROD_PORT ?? 3200);
const devURL = `http://localhost:${DEV_PORT}`;
const prodURL = `http://localhost:${PROD_PORT}`;
const isCI = Boolean(process.env.CI);

/**
 * End-to-end tests (`pnpm e2e`). Two servers start automatically:
 *
 * - dev (`next dev`, port 3100, ENABLE_DEV_ROUTES=true): smoke, theme, the /dev gallery (axe,
 *   responsive screenshots, keyboard paths). Projects: desktop-chromium and mobile-390.
 * - production (`next start`, port 3200): smoke and theme against the real build, plus
 *   prod-only.spec.ts (/dev/* must be 404). CI builds in an earlier step; locally the command builds
 *   first. A dev server already running on 3000 is untouched.
 *
 * Gallery screenshots are written to test-results/gallery/ (git-ignored).
 */
export default defineConfig({
  testDir: "e2e",
  // Compiles the gallery routes once on the dev server before tests run in parallel.
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  // A shared development server can reload other pages while compiling cold routes.
  // Keep stateful journeys serial locally as well as in CI.
  workers: 1,
  reporter: isCI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "desktop-chromium",
      testIgnore: /prod-only\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], baseURL: devURL },
    },
    {
      name: "mobile-390",
      testIgnore: /prod-only\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: devURL,
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "production",
      testMatch: [/smoke\.spec\.ts/, /theme\.spec\.ts/, /prod-only\.spec\.ts/],
      use: { ...devices["Desktop Chrome"], baseURL: prodURL },
    },
  ],
  webServer: [
    {
      command:
        "pnpm -F worker build && exec node --env-file-if-exists=.env apps/worker/dist/index.js",
      wait: { stdout: /worker.started/ },
      gracefulShutdown: { signal: "SIGTERM", timeout: 12_000 },
      timeout: 30_000,
    },
    {
      command: `pnpm -F web dev --port ${DEV_PORT}`,
      url: `${devURL}/api/health`,
      env: { ENABLE_DEV_ROUTES: "true", APP_BASE_URL: devURL },
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
    {
      command: isCI
        ? `pnpm -F web start --port ${PROD_PORT}`
        : `pnpm -F web build && pnpm -F web start --port ${PROD_PORT}`,
      url: `${prodURL}/api/health`,
      // The env loader refuses ENABLE_DEV_ROUTES=true in production, so it is pinned off here.
      env: { ENABLE_DEV_ROUTES: "false", APP_BASE_URL: prodURL },
      reuseExistingServer: !isCI,
      timeout: 240_000,
    },
  ],
});
