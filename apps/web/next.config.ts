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
  logging: {
    incomingRequests: { ignore: [/\/api\/v1\/integrations\/github\/callback/] },
    serverFunctions: false,
  },
  reactStrictMode: true,
  // Pin the monorepo root explicitly instead of relying on lockfile detection.
  turbopack: { root: workspaceRoot },
  outputFileTracingRoot: workspaceRoot,
  experimental: {
    // Student CSV import uploads files of up to 2 MB through a Server Action (Prompt 9.3; plan.md
    // §14.1.1). The default 1 MB limit counts the multipart overhead too, so allow 3 MB. The
    // import parser still rejects files over 2 MB.
    serverActions: { bodySizeLimit: "3mb" },
  },
};

export default nextConfig;
