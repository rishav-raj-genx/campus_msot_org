import type { Module } from "./types";

export type RouteZone =
  "public" | "auth_public" | "practice_reserved" | "app" | "admin" | "hq" | "api";

export interface RouteManifestEntry {
  readonly key: string;
  readonly pattern: string;
  readonly samplePath: string;
  readonly zone: RouteZone;
  readonly module: Module;
  /** File path relative to `apps/web/src/app` for filesystem sync checks, when backed by a page/route file. */
  readonly appFile?: string;
}

/**
 * Canonical manifest of every public page, reserved practice redirect, private zone route, and
 * API endpoint in the application. Every route here MUST have a matching row in `authz.matrix.ts`.
 */
export const ROUTE_MANIFEST: readonly RouteManifestEntry[] = [
  // Public informational pages (PublicShell)
  {
    key: "route.public.home",
    pattern: "/",
    samplePath: "/",
    zone: "public",
    module: "public",
    appFile: "(public)/page.tsx",
  },
  {
    key: "route.public.campus",
    pattern: "/campuses/[slug]",
    samplePath: "/campuses/ghaziabad",
    zone: "public",
    module: "campus_public",
    appFile: "(public)/campuses/[slug]/page.tsx",
  },
  {
    key: "route.public.practice",
    pattern: "/practice",
    samplePath: "/practice",
    zone: "public",
    module: "practice",
    appFile: "(public)/practice/page.tsx",
  },
  {
    key: "route.public.about",
    pattern: "/about",
    samplePath: "/about",
    zone: "public",
    module: "public",
    appFile: "(public)/about/page.tsx",
  },
  {
    key: "route.public.help",
    pattern: "/help",
    samplePath: "/help",
    zone: "public",
    module: "public",
    appFile: "(public)/help/page.tsx",
  },
  {
    key: "route.public.privacy",
    pattern: "/privacy",
    samplePath: "/privacy",
    zone: "public",
    module: "public",
    appFile: "(public)/privacy/page.tsx",
  },
  {
    key: "route.public.terms",
    pattern: "/terms",
    samplePath: "/terms",
    zone: "public",
    module: "public",
    appFile: "(public)/terms/page.tsx",
  },

  // Public auth flow pages
  {
    key: "route.auth.activate",
    pattern: "/activate",
    samplePath: "/activate",
    zone: "auth_public",
    module: "activation",
    appFile: "(public)/activate/page.tsx",
  },
  {
    key: "route.auth.activate_verify",
    pattern: "/activate/verify",
    samplePath: "/activate/verify",
    zone: "auth_public",
    module: "activation",
    appFile: "(public)/activate/verify/page.tsx",
  },
  {
    key: "route.auth.login",
    pattern: "/login",
    samplePath: "/login",
    zone: "auth_public",
    module: "auth",
    appFile: "(public)/login/page.tsx",
  },
  {
    key: "route.auth.forgot_password",
    pattern: "/forgot-password",
    samplePath: "/forgot-password",
    zone: "auth_public",
    module: "auth",
    appFile: "(public)/forgot-password/page.tsx",
  },
  {
    key: "route.auth.reset_password",
    pattern: "/reset-password",
    samplePath: "/reset-password",
    zone: "auth_public",
    module: "auth",
    appFile: "(public)/reset-password/page.tsx",
  },
  {
    key: "route.auth.set_password",
    pattern: "/set-password",
    samplePath: "/set-password",
    zone: "auth_public",
    module: "auth",
    appFile: "(public)/set-password/page.tsx",
  },
  {
    key: "route.auth.mfa_setup",
    pattern: "/mfa/setup",
    samplePath: "/mfa/setup",
    zone: "auth_public",
    module: "auth",
    appFile: "(public)/mfa/setup/page.tsx",
  },
  {
    key: "route.auth.mfa_verify",
    pattern: "/mfa/verify",
    samplePath: "/mfa/verify",
    zone: "auth_public",
    module: "auth",
    appFile: "(public)/mfa/verify/page.tsx",
  },
  {
    key: "route.auth.reauth",
    pattern: "/reauth",
    samplePath: "/reauth",
    zone: "auth_public",
    module: "auth",
    appFile: "(public)/reauth/page.tsx",
  },

  {
    key: "route.auth.staff_accept",
    pattern: "/staff/accept",
    samplePath: "/staff/accept",
    zone: "auth_public",
    module: "auth",
    appFile: "(public)/staff/accept/page.tsx",
  },

  // Reserved Interview Practice redirects (307 -> /practice in proxy.ts)
  {
    key: "route.practice.reserved_subpath",
    pattern: "/practice/*",
    samplePath: "/practice/dsa",
    zone: "practice_reserved",
    module: "practice",
  },
  {
    key: "route.practice.reserved_ide",
    pattern: "/ide",
    samplePath: "/ide",
    zone: "practice_reserved",
    module: "practice",
  },
  {
    key: "route.practice.reserved_ide_subpath",
    pattern: "/ide/*",
    samplePath: "/ide/python",
    zone: "practice_reserved",
    module: "practice",
  },
  {
    key: "route.practice.reserved_mock_tests",
    pattern: "/mock-tests*",
    samplePath: "/mock-tests",
    zone: "practice_reserved",
    module: "practice",
  },
  {
    key: "route.practice.reserved_contests",
    pattern: "/contests*",
    samplePath: "/contests",
    zone: "practice_reserved",
    module: "practice",
  },
  {
    key: "route.practice.reserved_learn",
    pattern: "/learn*",
    samplePath: "/learn/diagrams/tcp",
    zone: "practice_reserved",
    module: "practice",
  },

  // Private Zone roots
  {
    key: "route.zone.app",
    pattern: "/app",
    samplePath: "/app",
    zone: "app",
    module: "profile",
    appFile: "app/page.tsx",
  },
  {
    key: "route.app.settings",
    pattern: "/app/me/settings",
    samplePath: "/app/me/settings",
    zone: "app",
    module: "auth",
    appFile: "app/me/settings/page.tsx",
  },
  {
    key: "route.zone.admin",
    pattern: "/admin",
    samplePath: "/admin",
    zone: "admin",
    module: "students",
    appFile: "admin/page.tsx",
  },
  {
    key: "route.admin.students",
    pattern: "/admin/students",
    samplePath: "/admin/students",
    zone: "admin",
    module: "students",
    appFile: "admin/students/page.tsx",
  },
  {
    key: "route.admin.students_new",
    pattern: "/admin/students/new",
    samplePath: "/admin/students/new",
    zone: "admin",
    module: "students",
    appFile: "admin/students/new/page.tsx",
  },
  {
    key: "route.admin.student_detail",
    pattern: "/admin/students/[id]",
    samplePath: "/admin/students/01900000-0000-7000-8000-000000000001",
    zone: "admin",
    module: "students",
    appFile: "admin/students/[id]/page.tsx",
  },
  {
    key: "route.zone.hq",
    pattern: "/hq",
    samplePath: "/hq",
    zone: "hq",
    module: "tenancy",
    appFile: "hq/page.tsx",
  },
  {
    key: "route.hq.campuses",
    pattern: "/hq/campuses",
    samplePath: "/hq/campuses",
    zone: "hq",
    module: "tenancy",
    appFile: "hq/campuses/page.tsx",
  },
  {
    key: "route.hq.campus",
    pattern: "/hq/campuses/[slug]",
    samplePath: "/hq/campuses/ghaziabad",
    zone: "hq",
    module: "tenancy",
    appFile: "hq/campuses/[slug]/page.tsx",
  },
  {
    key: "route.hq.admins",
    pattern: "/hq/admins",
    samplePath: "/hq/admins",
    zone: "hq",
    module: "admin_team",
    appFile: "hq/admins/page.tsx",
  },
  {
    key: "route.hq.students",
    pattern: "/hq/students",
    samplePath: "/hq/students",
    zone: "hq",
    module: "students",
    appFile: "hq/students/page.tsx",
  },
  {
    key: "route.hq.students_new",
    pattern: "/hq/students/new",
    samplePath: "/hq/students/new",
    zone: "hq",
    module: "students",
    appFile: "hq/students/new/page.tsx",
  },
  {
    key: "route.hq.student_detail",
    pattern: "/hq/students/[id]",
    samplePath: "/hq/students/01900000-0000-7000-8000-000000000001",
    zone: "hq",
    module: "students",
    appFile: "hq/students/[id]/page.tsx",
  },
  {
    key: "route.hq.settings",
    pattern: "/hq/settings",
    samplePath: "/hq/settings",
    zone: "hq",
    module: "settings",
    appFile: "hq/settings/page.tsx",
  },

  // API endpoints
  {
    key: "route.api.health",
    pattern: "/api/health",
    samplePath: "/api/health",
    zone: "api",
    module: "public",
    appFile: "api/health/route.ts",
  },
  {
    key: "route.api.auth",
    pattern: "/api/auth/[...all]",
    samplePath: "/api/auth/get-session",
    zone: "api",
    module: "auth",
    appFile: "api/auth/[...all]/route.ts",
  },
  {
    key: "api.me.get",
    pattern: "/api/v1/me",
    samplePath: "/api/v1/me",
    zone: "api",
    module: "auth",
    appFile: "api/v1/me/route.ts",
  },
  {
    key: "api.exports.csv",
    pattern: "/api/v1/exports/[list]",
    samplePath: "/api/v1/exports/students.csv",
    zone: "api",
    module: "exports",
    appFile: "api/v1/exports/[list]/route.ts",
  },
] as const;

export function getRouteManifestKeys(): readonly string[] {
  return ROUTE_MANIFEST.map((entry) => entry.key);
}
