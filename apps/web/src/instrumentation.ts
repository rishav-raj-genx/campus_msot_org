/**
 * Runs once when a Next.js server instance starts, before it handles requests.
 * Validates server configuration so a misconfigured deployment fails fast, with an error that names
 * the variables involved but never prints their values.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { loadServerEnv } = await import("@campus-msot/config/env");
  loadServerEnv();
}
