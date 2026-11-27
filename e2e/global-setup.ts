/**
 * `next dev` compiles each route on its first request, and a compile can reload pages that are
 * already open. Requesting every dev-server route once, one at a time, before the parallel tests
 * start keeps them from racing the compiler. Runs after the web servers are up.
 */
const DEV_URL = `http://localhost:${process.env.E2E_PORT ?? 3100}`;
const ROUTES = [
  "/",
  "/login",
  "/forgot-password",
  "/reset-password",
  "/set-password",
  "/mfa/setup",
  "/mfa/verify",
  "/reauth",
  "/dev/components",
  "/dev/shells",
  "/dev/shells/public",
  "/dev/shells/member",
  "/dev/shells/admin",
  "/dev/shells/hq",
  "/this-route-does-not-exist",
];

export default async function globalSetup(): Promise<void> {
  for (const route of ROUTES) {
    await fetch(`${DEV_URL}${route}`, { signal: AbortSignal.timeout(120_000) }).catch(
      () => undefined,
    );
  }
}
