import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { MfaRequiredError } from "@campus-msot/core/auth";
import {
  ProfileIncompleteError,
  can,
  getViewer,
  scopeFor,
  type AuthenticatedViewer,
  type Scope,
  type Viewer,
} from "@campus-msot/core/authz";
import { listActivePublicCampuses } from "@campus-msot/core/dal";

import { buildLoginRedirectPath } from "@/lib/routes";

export async function getRequestPathname(fallback: string): Promise<string> {
  const hdrs = await headers();
  return hdrs.get("x-pathname") ?? fallback;
}

/**
 * Resolve the current {@link Viewer} on the server. If a Super Admin has not enrolled TOTP yet,
 * redirects immediately to `/mfa/setup`.
 */
export async function getServerViewer(): Promise<Viewer> {
  const hdrs = await headers();
  try {
    return await getViewer({ headers: hdrs });
  } catch (error) {
    if (error instanceof MfaRequiredError) {
      redirect("/mfa/setup");
    }
    throw error;
  }
}

export type ZoneCheckResult<T> =
  | { readonly allowed: true; readonly data: T }
  | { readonly allowed: false; readonly whoCanSee: string; readonly backHref: string };

const PROFILE_GATE_EXEMPT_PREFIXES = ["/app/onboarding", "/app/me/settings"] as const;

function isProfileGateExempt(pathname: string): boolean {
  if (pathname === "/app") return true;
  return PROFILE_GATE_EXEMPT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Guard `/app`: requires an active verified student. For sub-routes outside `/app`, `/app/onboarding`,
 * and `/app/me/settings`, checks `ProfileIncomplete` and redirects to `/app` (Phase 10 changes the
 * redirect target to `/app/onboarding`).
 */
export async function checkMemberZoneAccess(): Promise<
  ZoneCheckResult<{ viewer: AuthenticatedViewer }>
> {
  const pathname = await getRequestPathname("/app");
  const viewer = await getServerViewer();
  if (!viewer.authenticated) {
    redirect(buildLoginRedirectPath(pathname));
  }

  const decision = can(viewer, "profile:read_own", { studentId: viewer.student?.id });
  if (!decision.allowed) {
    return {
      allowed: false,
      whoCanSee: "Active, verified Mirai students.",
      backHref: "/",
    };
  }

  if (!isProfileGateExempt(pathname)) {
    const memberDecision = can(viewer, "directory:read");
    if (!memberDecision.allowed && memberDecision.reason === "profile_incomplete") {
      // Throw ProfileIncompleteError internally for semantics, then redirect to /app until Phase 10
      // adds /app/onboarding.
      const err = new ProfileIncompleteError();
      void err;
      redirect("/app");
    }
  }

  return { allowed: true, data: { viewer } };
}

/** Guard `/admin`: requires an active `campus_admin` grant and loads the assigned campus label via DAL. */
export async function checkAdminZoneAccess(): Promise<
  ZoneCheckResult<{ viewer: AuthenticatedViewer; campusName: string; scope: Scope }>
> {
  const pathname = await getRequestPathname("/admin");
  const viewer = await getServerViewer();
  if (!viewer.authenticated) {
    redirect(buildLoginRedirectPath(pathname));
  }

  const caGrant = viewer.grants.find((g) => g.role === "campus_admin");
  if (!caGrant) {
    return {
      allowed: false,
      whoCanSee: "Campus Admins assigned to a campus.",
      backHref: viewer.student ? "/app" : "/",
    };
  }

  const decision = can(viewer, "students:read", { campusId: caGrant.campusId });
  if (!decision.allowed) {
    return {
      allowed: false,
      whoCanSee: "Campus Admins assigned to a campus.",
      backHref: viewer.student ? "/app" : "/",
    };
  }

  const scope = await scopeFor(viewer, "students", "read");
  const campuses = await listActivePublicCampuses(scope);
  const campusName = campuses[0]?.displayLabel ?? campuses[0]?.name ?? "Assigned campus";

  return { allowed: true, data: { viewer, campusName, scope } };
}

/** Guard `/hq`: requires an active `super_admin` grant with TOTP MFA satisfied. */
export async function checkHqZoneAccess(): Promise<
  ZoneCheckResult<{ viewer: AuthenticatedViewer; scope: Scope }>
> {
  const pathname = await getRequestPathname("/hq");
  const viewer = await getServerViewer();
  if (!viewer.authenticated) {
    redirect(buildLoginRedirectPath(pathname));
  }

  const decision = can(viewer, "tenancy:manage");
  if (!decision.allowed) {
    const hasCa = viewer.grants.some((g) => g.role === "campus_admin");
    return {
      allowed: false,
      whoCanSee: "Mirai HQ Super Admins.",
      backHref: hasCa ? "/admin" : viewer.student ? "/app" : "/",
    };
  }

  const scope = await scopeFor(viewer, "tenancy", "read");
  return { allowed: true, data: { viewer, scope } };
}
