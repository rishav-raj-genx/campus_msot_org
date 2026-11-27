import { existsSync } from "node:fs";
import path from "node:path";

import type { NextConfig } from "next";

/** Nearest ancestor of the app folder that holds pnpm-workspace.yaml (the monorepo root). */
function findWorkspaceRoot(start: string): string {
  let dir = start;
  while (!existsSync(path.join(dir, "pnpm-workspace.yaml"))) {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error("pnpm-workspace.yaml not found above " + start);
    dir = parent;
  }
  return dir;
}

const workspaceRoot = findWorkspaceRoot(process.cwd());

// Next.js loads .env* files only from apps/web. Docker Compose and the worker share one .env at the
// workspace root, so load it here as well. Variables that are already set (the real environment, or
// apps/web/.env*) are never overridden. Deployed environments set real variables and have no .env.
const rootEnvFile = path.join(workspaceRoot, ".env");
if (existsSync(rootEnvFile)) process.loadEnvFile(rootEnvFile);

const nextConfig: NextConfig = {
  // Do not advertise the framework in response headers.
  poweredByHeader: false,
  reactStrictMode: true,
  // Pin the monorepo root explicitly instead of relying on lockfile detection.
  turbopack: { root: workspaceRoot },
  outputFileTracingRoot: workspaceRoot,
};

export default nextConfig;
