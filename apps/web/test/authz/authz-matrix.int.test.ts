/**
 * Generated Authorization Matrix runner (`pnpm test:authz`, Prompt 5.5, plan.md §10.3).
 * 1. Auto-imports every Server Action & API Route Handler in `apps/web/src` so `ACTION_REGISTRY`
 *    is completely populated.
 * 2. Fails if any registered action or manifest route lacks a matrix row.
 * 3. Executes every matrix row against all 9 integration DB fixtures and asserts no `forbiddenKeys`.
 * 4. Exercises `tamper()` helpers against DS-1 campus isolation, cohort scope, and field projectors.
 */
import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import {
  ACTION_REGISTRY,
  ForbiddenError,
  NotFoundError,
  ROUTE_MANIFEST,
  action,
  allowedKeysFor,
  can,
  getRegisteredActions,
  getRouteManifestKeys,
  getViewer,
  project,
  routeHandler,
  scopeFor,
  type Audience,
  type RouteManifestEntry,
  type Viewer,
} from "@campus-msot/core/authz";
import {
  AUTHZ_FIXTURE_IDS,
  assertNoForbiddenKeys,
  schema,
  seedAuthzFixtures,
  tamper,
  withAuthzRollback,
  type AuthzFixtureId,
  type AuthzFixtureSet,
} from "@campus-msot/core/authz/testing";
import { getPublicCampusBySlug, getStudentById, listStudents } from "@campus-msot/core/dal";

import {
  AUTHZ_MATRIX,
  assertMatrixCoverage,
  type AuthzMatrixRow,
  type MatrixOutcome,
} from "./authz.matrix";

import { GET as getHealth } from "@/app/api/health/route";
import { requestActivationAction, verifyActivationAction } from "@/lib/activation-actions";
import { handleGetMe } from "@/lib/api-me";
import { revokeAllSessionsAction, revokeOwnSessionAction } from "@/lib/settings-actions";
import "@/lib/auth-actions";
import "@/app/api/v1/me/route";
import { proxy } from "@/proxy";

function findWebHandlerFiles(dir: string, suffix: string): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findWebHandlerFiles(full, suffix));
    } else if (entry.name.endsWith(suffix)) {
      results.push(full);
    }
  }
  return results.sort();
}

beforeAll(async () => {
  const webSrcRoot = resolve(import.meta.dirname, "../../src");
  const apiRoutes = findWebHandlerFiles(join(webSrcRoot, "app/api"), "route.ts");
  const actionFiles = findWebHandlerFiles(join(webSrcRoot, "lib"), "actions.ts");
  for (const file of [...apiRoutes, ...actionFiles]) {
    await import(pathToFileURL(file).href);
  }
});

function buildRequest(
  baseURL: string,
  path: string,
  options: { readonly cookie?: string | null; readonly method?: string } = {},
): NextRequest {
  const headers = new Headers();
  if (options.cookie) {
    headers.set("cookie", options.cookie);
  }
  return new NextRequest(new URL(path, baseURL), {
    method: options.method ?? "GET",
    headers,
  });
}

function evaluateZoneAccess(viewer: Viewer, zone: "app" | "admin" | "hq"): MatrixOutcome {
  if (!viewer.authenticated) return "redirect_login";

  if (zone === "app") {
    const decision = can(viewer, "profile:read_own", { studentId: viewer.student?.id });
    return decision.allowed ? "allow" : "deny";
  }

  if (zone === "admin") {
    const caGrant = viewer.grants.find((g) => g.role === "campus_admin");
    if (!caGrant) return "deny";
    return can(viewer, "students:read", { campusId: caGrant.campusId }).allowed ? "allow" : "deny";
  }

  return can(viewer, "tenancy:manage").allowed ? "allow" : "deny";
}

function evaluatePhase4AuthActionOutcome(key: string, viewer: Viewer): MatrixOutcome {
  if (
    key === "auth.login" ||
    key === "auth.activation_request" ||
    key === "auth.activation_verify" ||
    key === "auth.forgot_password" ||
    key === "auth.reset_password" ||
    key === "auth.set_password" ||
    key === "auth.mfa_verify_login"
  ) {
    return can(viewer, "public:read").allowed ? "allow" : "deny";
  }

  if (!viewer.authenticated) return "deny";
  return can(viewer, "auth:session_read", { studentId: viewer.student?.id }).allowed
    ? "allow"
    : "deny";
}

async function assertRouteExecution(
  tx: Parameters<Parameters<typeof withAuthzRollback>[0]>[0],
  fixtureSet: AuthzFixtureSet,
  row: AuthzMatrixRow,
  manifestEntry: RouteManifestEntry,
  fixtureId: AuthzFixtureId,
): Promise<void> {
  const entry = fixtureSet.fixtures[fixtureId];
  const expected = row.outcomes[fixtureId];

  const req = buildRequest(fixtureSet.baseURL, manifestEntry.samplePath, { cookie: entry.cookie });
  const proxyResponse = proxy(req);

  if (manifestEntry.zone === "practice_reserved") {
    expect(expected).toBe("redirect_practice");
    expect(proxyResponse.status, `${row.key} (${fixtureId})`).toBe(307);
    expect(new URL(proxyResponse.headers.get("location") ?? "", fixtureSet.baseURL).pathname).toBe(
      "/practice",
    );
    return;
  }

  if (
    manifestEntry.zone === "app" ||
    manifestEntry.zone === "admin" ||
    manifestEntry.zone === "hq"
  ) {
    expect(proxyResponse.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(proxyResponse.headers.get("cache-control")).toBe("private, no-store");

    if (fixtureId === "anon") {
      expect(expected).toBe("redirect_login");
      expect(proxyResponse.status).toBe(307);
      const location = proxyResponse.headers.get("location") ?? "";
      expect(location).toContain("/login?next=");
    } else {
      expect(proxyResponse.headers.get("x-middleware-next")).toBe("1");
    }

    const actualOutcome = evaluateZoneAccess(entry.viewer, manifestEntry.zone);
    expect(actualOutcome, `${row.key} (${fixtureId})`).toBe(expected);
    return;
  }

  if (manifestEntry.zone === "public" || manifestEntry.zone === "auth_public") {
    expect(proxyResponse.headers.get("x-middleware-next")).toBe("1");
    expect(proxyResponse.headers.get("content-security-policy")).toBeTruthy();

    if (row.key === "route.public.campus") {
      const scope = await scopeFor(entry.viewer, "campus_public", "read", { db: tx });
      const activeCampus = await getPublicCampusBySlug(scope, fixtureSet.campuses.G.slug, tx);
      expect(activeCampus).toBeTruthy();
      assertNoForbiddenKeys(
        activeCampus,
        row.forbiddenKeys?.[entry.audience],
        `${row.key} (${fixtureId})`,
      );

      const inactiveCampus = await getPublicCampusBySlug(
        scope,
        fixtureSet.campuses.inactive.slug,
        tx,
      );
      expect(inactiveCampus).toBeNull();
    }
    expect(expected).toBe("allow");
    return;
  }

  // API routes
  expect(proxyResponse.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  expect(proxyResponse.headers.get("cache-control")).toBe("private, no-store");

  if (row.key === "route.api.health") {
    const res = getHealth();
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    assertNoForbiddenKeys(body, row.forbiddenKeys?.[entry.audience], `${row.key} (${fixtureId})`);
    return;
  }

  if (row.key === "route.api.auth") {
    const res = await fixtureSet.auth.handler(req);
    expect(res.status).toBe(200);
    const sessionBody = (await res.json()) as unknown;
    assertNoForbiddenKeys(
      sessionBody,
      row.forbiddenKeys?.[entry.audience],
      `${row.key} (${fixtureId})`,
    );
    return;
  }

  if (row.key === "api.me.get") {
    const res = await handleGetMe(req, {
      db: tx,
      getViewer: async (r) => getViewer({ auth: fixtureSet.auth, headers: r.headers, db: tx }),
      withTransaction: async (fn) => fn(tx as never),
    });
    if (expected === "deny") {
      expect(res.status, `${row.key} (${fixtureId})`).toBe(401);
      expect(await res.text(), `${row.key} (${fixtureId}) 401 body`).toBe("");
      return;
    }
    expect(res.status, `${row.key} (${fixtureId})`).toBe(200);
    const json = (await res.json()) as unknown;
    assertNoForbiddenKeys(json, row.forbiddenKeys?.[entry.audience], `${row.key} (${fixtureId})`);
  }
}

describe("Authorization Matrix Harness (Prompt 5.5)", () => {
  it("requires a matrix row for every registered action and every route manifest entry", () => {
    const actionKeys = getRegisteredActions().map((entry) => entry.key);
    const routeKeys = getRouteManifestKeys();

    expect(actionKeys.length).toBeGreaterThanOrEqual(10);
    expect(ACTION_REGISTRY.has("api.me.get")).toBe(true);
    expect(ACTION_REGISTRY.has("auth.login")).toBe(true);
    expect(routeKeys.length).toBeGreaterThanOrEqual(20);

    assertMatrixCoverage({
      registeredActionKeys: actionKeys,
      routeKeys,
      matrix: AUTHZ_MATRIX,
    });

    // Negative checks on the coverage gate itself: missing action / missing route / duplicate row
    expect(() =>
      assertMatrixCoverage({
        registeredActionKeys: [...actionKeys, "test.unmapped.action"],
        routeKeys,
        matrix: AUTHZ_MATRIX,
      }),
    ).toThrow(/test\.unmapped\.action/);
    expect(() =>
      assertMatrixCoverage({
        registeredActionKeys: actionKeys,
        routeKeys: [...routeKeys, "route.unmapped.page"],
        matrix: AUTHZ_MATRIX,
      }),
    ).toThrow(/route\.unmapped\.page/);
    expect(() =>
      assertMatrixCoverage({
        registeredActionKeys: actionKeys,
        routeKeys,
        matrix: [...AUTHZ_MATRIX, AUTHZ_MATRIX[0]!],
      }),
    ).toThrow(/Duplicate authz\.matrix\.ts rows/);
  });

  it("seeds canonical 9-actor integration fixtures and executes every route matrix row", () =>
    withAuthzRollback(async (tx) => {
      const fixtureSet = await seedAuthzFixtures(tx);
      const { stuG1, stuG2, stuG3, stuJ1, caG, presG, caJ, sa, anon } = fixtureSet.fixtures;

      // Validate DB fixture topology required by Prompt 5.5
      expect(anon.viewer.authenticated).toBe(false);
      expect(stuG1.batchId).toBe(stuG2.batchId);
      expect(stuG1.batchId).not.toBe(stuG3.batchId);
      expect(stuG1.campusId).toBe(stuG3.campusId);
      expect(stuG1.campusId).not.toBe(stuJ1.campusId);
      expect(caG.audience).toBe("campus_admin_staff");
      expect(caG.studentId).toBeNull();
      expect(presG.audience).toBe("campus_admin_student");
      expect(presG.studentId).not.toBeNull();
      expect(caJ.campusId).toBe(fixtureSet.campuses.J.id);
      expect(sa.viewer.authenticated).toBe(true);
      if (sa.viewer.authenticated) {
        expect(sa.viewer.twoFactorEnabled).toBe(true);
        expect(sa.viewer.grants.some((g) => g.role === "super_admin")).toBe(true);
      }

      const routeMap = new Map(ROUTE_MANIFEST.map((entry) => [entry.key, entry]));
      const rowMap = new Map(AUTHZ_MATRIX.map((row) => [row.key, row]));

      for (const manifestEntry of ROUTE_MANIFEST) {
        const row = rowMap.get(manifestEntry.key);
        if (!row) throw new Error(`Missing matrix row for route "${manifestEntry.key}".`);

        for (const fixtureId of AUTHZ_FIXTURE_IDS) {
          await assertRouteExecution(tx, fixtureSet, row, manifestEntry, fixtureId);
        }
      }

      for (const registered of getRegisteredActions()) {
        if (routeMap.has(registered.key)) continue;
        const row = rowMap.get(registered.key);
        if (!row) throw new Error(`Missing matrix row for action "${registered.key}".`);

        for (const fixtureId of AUTHZ_FIXTURE_IDS) {
          const entry = fixtureSet.fixtures[fixtureId];
          const actual = evaluatePhase4AuthActionOutcome(registered.key, entry.viewer);
          expect(actual, `${registered.key} (${fixtureId})`).toBe(row.outcomes[fixtureId]);
        }
      }

      // Execute auth.activation_request & auth.activation_verify directly through webAction
      for (const actor of [anon, stuG1]) {
        const res = await requestActivationAction(
          { email: "nonexistent@other.example.test" },
          {
            db: tx,
            getViewer: () => Promise.resolve(actor.viewer),
            withTransaction: (fn) => fn(tx as never),
            headers: new Headers({ "x-forwarded-for": "198.51.100.99" }),
          },
        );
        expect(res).toEqual({ message: "If you're eligible, we've emailed a link" });

        const verifyRes = await verifyActivationAction(
          {
            token: "nonexistent-token",
            rollNo: "DEMO-001",
            newPassword: "valid-password-123",
            confirmPassword: "valid-password-123",
          },
          {
            db: tx,
            getViewer: () => Promise.resolve(actor.viewer),
            withTransaction: (fn) => fn(tx as never),
            headers: new Headers({ "x-forwarded-for": "198.51.100.99" }),
          },
        );
        expect(verifyRes).toEqual({ status: "invalid", reason: "invalid_token" });
      }
    }));

  it("session management is self-only: a foreign session id is 404 and sign-out-everywhere stays within the user", () =>
    withAuthzRollback(async (tx) => {
      const fixtureSet = await seedAuthzFixtures(tx);
      const { stuG1, stuG2, anon } = fixtureSet.fixtures;
      if (!stuG1.viewer.authenticated || !stuG2.viewer.authenticated) {
        throw new Error("expected authenticated student fixtures");
      }
      const deps = (viewer: Viewer) => ({
        db: tx,
        getViewer: () => Promise.resolve(viewer),
        withTransaction: <T>(fn: (t: never) => Promise<T>) => fn(tx as never),
        headers: new Headers(),
      });
      const sessionExists = async (id: string) =>
        (await tx.select().from(schema.session).where(eq(schema.session.id, id))).length === 1;

      const foreignSessionId = stuG2.viewer.session.id;
      // Tamper: stuG1 submits stuG2's session id → 404, and stuG2's session survives.
      await expect(
        // The attacker posts the victim's session id as the form value.
        revokeOwnSessionAction({ sessionId: foreignSessionId }, deps(stuG1.viewer)),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(await sessionExists(foreignSessionId)).toBe(true);

      // Unknown id → the same 404.
      await expect(
        revokeOwnSessionAction(
          { sessionId: "00000000-0000-7000-8000-000000000000" },
          deps(stuG1.viewer),
        ),
      ).rejects.toBeInstanceOf(NotFoundError);

      // Anonymous → 401; server-only fields are rejected by the strict schema.
      await expect(
        revokeOwnSessionAction({ sessionId: foreignSessionId }, deps(anon.viewer)),
      ).rejects.toThrow(/Authentication is required/);
      await expect(
        revokeOwnSessionAction(
          { sessionId: stuG1.viewer.session.id, userId: stuG2.viewer.userId },
          deps(stuG1.viewer),
        ),
      ).rejects.toThrow();

      // Own session revoke works and is audited.
      expect(
        await revokeOwnSessionAction({ sessionId: stuG1.viewer.session.id }, deps(stuG1.viewer)),
      ).toEqual({ revoked: 1, current: true });
      expect(await sessionExists(stuG1.viewer.session.id)).toBe(false);

      // Sign out everywhere for stuG2 removes only stuG2's sessions.
      const others = await tx
        .select({ id: schema.session.id, userId: schema.session.userId })
        .from(schema.session);
      const result = await revokeAllSessionsAction({}, deps(stuG2.viewer));
      expect(result.revoked).toBe(others.filter((s) => s.userId === stuG2.viewer.userId).length);
      const remaining = await tx.select({ userId: schema.session.userId }).from(schema.session);
      expect(remaining.some((s) => s.userId === stuG2.viewer.userId)).toBe(false);
      expect(remaining.length).toBe(others.length - result.revoked);

      const audits = await tx
        .select()
        .from(schema.auditLog)
        .where(eq(schema.auditLog.action, "auth.sessions_revoked"));
      expect(audits.length).toBe(2);
    }));

  it("enforces DS-1 cross-campus isolation via tamper() helpers, audits authz.denied, and verifies audience forbiddenKeys", () =>
    withAuthzRollback(async (tx) => {
      const fixtureSet = await seedAuthzFixtures(tx);
      const { stuG1, stuJ1, caG, presG, caJ, sa } = fixtureSet.fixtures;

      // 1. Cross-campus read & list tampering: caG cannot read stuJ1 via DAL (returns 404 NotFoundError),
      //    nor scope a list query to campus J via requestedCampusId (returns 403 ForbiddenError)
      const caGScope = await scopeFor(caG.viewer, "students", "read", { db: tx });
      await expect(getStudentById(caGScope, stuJ1.studentId!, tx)).rejects.toBeInstanceOf(
        NotFoundError,
      );
      await expect(
        scopeFor(caG.viewer, "students", "read", {
          db: tx,
          requestedCampusId: fixtureSet.campuses.J.id,
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      const caGList = await listStudents(caGScope, {}, tx);
      expect(caGList.every((s) => s.campusId === fixtureSet.campuses.G.id)).toBe(true);
      expect(caGList.some((s) => s.id === stuJ1.studentId)).toBe(false);

      const caJScope = await scopeFor(caJ.viewer, "students", "read", { db: tx });
      await expect(getStudentById(caJScope, stuG1.studentId!, tx)).rejects.toBeInstanceOf(
        NotFoundError,
      );

      // 2. President dual-role (CR-09 / AC-ROLE-02): keeps own student profile + G campus admin,
      //    blocked from campus J and sees campus_admin_student fields (no default phone).
      const presScope = await scopeFor(presG.viewer, "students", "read", { db: tx });
      const presList = await listStudents(presScope, {}, tx);
      expect(presList.some((s) => s.id === stuG1.studentId)).toBe(true);
      expect(presList.some((s) => s.id === stuJ1.studentId)).toBe(false);
      assertNoForbiddenKeys(presList, ["phone", "userId", "deactivationReason"], "presG students");

      // 3. Super Admin sees all campuses via DAL and can filter without narrowing grant scope (DS-5)
      const saScope = await scopeFor(sa.viewer, "students", "read", { db: tx });
      expect(saScope.campusIds).toBe("all");
      const saList = await listStudents(saScope, {}, tx);
      expect(saList.some((s) => s.id === stuG1.studentId)).toBe(true);
      expect(saList.some((s) => s.id === stuJ1.studentId)).toBe(true);

      // 4. tamper() rewrites path, query, body, FormData, and Request without mutating inputs
      const originalBody = { campusId: fixtureSet.campuses.G.id, studentId: stuG1.studentId! };
      const tamperedBody = tamper.body(originalBody, {
        campusId: fixtureSet.campuses.J.id,
        studentId: stuJ1.studentId!,
      });
      expect(originalBody.campusId).toBe(fixtureSet.campuses.G.id);
      expect(tamperedBody.campusId).toBe(fixtureSet.campuses.J.id);
      expect(tamperedBody.studentId).toBe(stuJ1.studentId);

      const tamperedPath = tamper.path(
        `/campuses/${fixtureSet.campuses.G.id}/students/${stuG1.studentId}`,
        {
          campusId: fixtureSet.campuses.J.id,
          studentId: stuJ1.studentId!,
        },
      );
      expect(tamperedPath).toBe(
        `/campuses/${fixtureSet.campuses.J.id}/students/${stuJ1.studentId}`,
      );

      const tamperedQueryUrl = tamper.query("/api/v1/students?page=1", {
        campusId: fixtureSet.campuses.J.id,
        studentId: stuJ1.studentId!,
      });
      expect(tamperedQueryUrl).toContain(`campusId=${fixtureSet.campuses.J.id}`);
      expect(tamperedQueryUrl).toContain(`studentId=${stuJ1.studentId}`);
      expect(tamperedQueryUrl).toContain("page=1");

      const fd = new FormData();
      fd.set("campusId", fixtureSet.campuses.G.id);
      const tamperedFd = tamper.formData(fd, { campusId: fixtureSet.campuses.J.id });
      expect(tamperedFd.get("campusId")).toBe(fixtureSet.campuses.J.id);
      expect(fd.get("campusId")).toBe(fixtureSet.campuses.G.id);

      // 5. Execute tampered routeHandler + action requests as caG targeting campus J -> 403 + authz.denied audit
      const campusScopedAction = action(
        {
          key: "test.matrix.students.tamper_probe",
          module: "students",
          policy: async (_viewer, input, ctx) => {
            const scope = await ctx.scopeFor("students", "write", {
              requestedCampusId: input.campusId,
            });
            return { scope };
          },
        },
        z.object({ campusId: z.string().uuid(), studentId: z.string().uuid().optional() }),
        ({ policy }) => Promise.resolve({ campusIds: policy.scope.campusIds }),
        {
          db: tx,
          withTransaction: (fn) => fn(tx as never),
        },
      );

      const campusScopedRoute = routeHandler(
        {
          key: "test.matrix.api.tamper_probe",
          module: "students",
          policy: async (_viewer, input, ctx) => {
            const scope = await ctx.scopeFor("students", "write", {
              requestedCampusId: input.campusId,
            });
            return { scope };
          },
        },
        z.object({ campusId: z.string().uuid(), studentId: z.string().uuid().optional() }),
        ({ policy }) => Promise.resolve(Response.json({ campusIds: policy.scope.campusIds })),
        {
          db: tx,
          withTransaction: (fn) => fn(tx as never),
        },
      );

      // Re-registering test-only probe keys into matrix expectation doesn't pollute coverage test
      // because coverage test runs before this test; even better, test rejection + audit row!
      await expect(
        campusScopedAction(tamper.campusId(originalBody, fixtureSet.campuses.J.id), {
          getViewer: () => Promise.resolve(caG.viewer),
          requestId: "req-matrix-tamper-action",
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);

      const validReq = new Request(`${fixtureSet.baseURL}/api/v1/probe`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: fixtureSet.baseURL,
          cookie: caG.cookie ?? "",
          "x-request-id": "req-matrix-tamper-route",
        },
        body: JSON.stringify(originalBody),
      });
      const tamperedReq = await tamper.request(validReq, {
        campusId: fixtureSet.campuses.J.id,
        studentId: stuJ1.studentId!,
      });
      const routeRes = await campusScopedRoute(tamperedReq, {
        getViewer: () => Promise.resolve(caG.viewer),
      });
      expect(routeRes.status).toBe(403);

      const deniedRows = await tx
        .select()
        .from(schema.auditLog)
        .where(eq(schema.auditLog.action, "authz.denied"));
      expect(deniedRows.length).toBeGreaterThanOrEqual(2);

      // 6. Field projector key enforcement across audiences (stuG1 vs stuG2 member vs anonymous)
      const [rawStuG1] = await tx
        .select()
        .from(schema.student)
        .where(eq(schema.student.id, stuG1.studentId!));
      const [rawCampusG] = await tx
        .select()
        .from(schema.campus)
        .where(eq(schema.campus.id, fixtureSet.campuses.G.id));

      const audiences: readonly Audience[] = [
        "anonymous",
        "members",
        "campus_admin_student",
        "campus_admin_staff",
        "super_admin",
        "self",
      ];
      for (const audience of audiences) {
        const projectedCampus = project(
          rawCampusG as unknown as Record<string, unknown>,
          "campus",
          audience,
        );
        const allowedCampus = new Set(allowedKeysFor("campus", audience));
        for (const key of Object.keys(projectedCampus)) {
          expect(allowedCampus.has(key)).toBe(true);
        }

        const projectedStudent = project(
          rawStuG1 as unknown as Record<string, unknown>,
          "student",
          audience,
        );
        const allowedStudent = new Set(allowedKeysFor("student", audience));
        for (const key of Object.keys(projectedStudent)) {
          expect(allowedStudent.has(key)).toBe(true);
        }
        if (audience === "anonymous") {
          expect(Object.keys(projectedStudent)).toEqual([]);
        }
        if (audience === "members") {
          assertNoForbiddenKeys(
            projectedStudent,
            ["rollNo", "officialEmail", "phone", "userId", "deactivationReason"],
            "student projected for members",
          );
        }
      }
    }));
});
