# Phase handoff (latest)

**From:** Phase 6, Student activation and session management: **PASS** (2026-11-27). Phases 4 and 5
were re-audited in the same chat (both PASS).
**To:** Phase 7, HQ structure and admin management (start a new chat with Prompt 7.1)
**Work interrupted?** No. There is no partial resume point.

## Phase 6 interfaces (added or changed)

- **Activation** (`@campus-msot/core/auth`): `requestStudentActivation(db, { email, ip, … })` → always
  `{ message: ACTIVATION_POLICY.genericRequestMessage }` (throws `ActivationRateLimitError`);
  `verifyStudentActivation(db, { token, rollNo, newPassword, … })` →
  `{ status: "verified", userId, studentId, email } | { status: "invalid", reason: "invalid_token" | "wrong_roll_no" | "burned" }`;
  `isStudentActivationTokenValid(db, token)`. Call verify inside a transaction (the web action does).
- **Provisioning instance:** `createAuth({ …, serverProvisioning: true })` enables Better Auth's
  `auth.api.signUpEmail` with `autoSignIn: false`. Use it only server-side inside a transaction (Phase
  7 staff invites can reuse it); never mount it or export it to the web app. It answers a duplicate
  email with a synthetic user, so check that the email is free first and re-check the created row.
- **Sessions:** `listOwnSessions(db?, userId, now?)`, `revokeOwnSession(db, userId, sessionId)` (false
  for missing or foreign ids → callers answer 404), `revokeAllSessionsForUser(db, userId, { exceptSessionId? })`,
  `summarizeUserAgent(ua)`.
- **DAL:** `getOwnMemberContext(scope)` → `{ campusLabel, batchLabel }` from `scope.ownStudentId`.
- **Server actions** (`apps/web/src/lib/`): `auth.activation_request`, `auth.activation_verify`
  (`activation-actions.ts`); `auth.session_revoke`, `auth.sessions_revoke_all`, `auth.password_change`
  (`settings-actions.ts`). Audits: `auth.activation_requested`, `auth.activate`, `auth.sessions_revoked`,
  `auth.password_changed`.
- **Better Auth HTTP routes now 404:** `/list-sessions`, `/revoke-session`, `/revoke-sessions`,
  `/revoke-other-sessions`, `/change-password` (server `auth.api` calls still work). `session.freshAge = 0`:
  use `requireFreshAuth(15)` / `isFreshAuth` for sensitive actions.
- **Routes:** `/app/me/settings` (manifest key `route.app.settings`); `/login?activated=1` notice;
  login without `next` lands on the zone home (`zoneHomeForRoles`).

## Repository state

- Branch `main`, HEAD `63ff85a` (Phases 1–3 committed at `63ff85a`; Phases 4–6 remain uncommitted in the working tree per G13).
- Legacy code: read-only via `git show 9b79ad9:<path>`. Do not restore it (G3).
- Local `.env` (git-ignored) sets `POSTGRES_PORT=5433`, `DATABASE_*` / `TEST_DATABASE_*` on 5433, `ENABLE_DEV_ROUTES=true`, `BETTER_AUTH_SECRET`, and `SMTP_*` / `MAIL_FROM` pointing at Mailpit. `.env.example` contains variable names only.
- Docker Compose project `campus-msot` (`db` Postgres 17 and `mailpit`) is running and healthy; migrations `0000`–`0006` are applied to `campus_msot_dev`.

## How to add a new action, route, or field (Phase 5+)

Every mutation, read endpoint, page route, and field added in Phases 6+ must wire through all four layers:

1. **Action / Route Handler & Registry (`@campus-msot/core/authz`, `apps/web/src/lib/action.ts`):**
   - Server Actions: wrap with `webAction({ key, module, policy, audit?, tags? }, zodSchema, handler)` (or `action()` in core tests). Wrapper order is fixed: `getViewer` -> `zodSchema.strict().parse` -> `policy(viewer, input, { db, scopeFor })` -> DB transaction -> `writeAudit` -> `revalidateTag`.
   - Route Handlers: wrap with `routeHandler({ key, module, policy, audit?, allowAnonymous?, privateCacheHeaders? }, zodSchema, handler)`. Export only HTTP verbs (`GET`, `POST`, etc.) from Next.js `route.ts` files and place the shared handler helper under `apps/web/src/lib/` if tests invoke it directly. State-changing methods automatically enforce same-origin `Origin`/`Referer` and `application/json`.
   - Calling `action()` / `routeHandler()` registers the key into `ACTION_REGISTRY`. Every `students`/`tenancy`/`campus` policy must resolve a branded `Scope` via `ctx.scopeFor(module, intent, { requestedCampusId? })` — DS-1 mismatches throw `ForbiddenError` and record rate-limited `authz.denied` audit rows.

2. **Route Manifest (`packages/core/src/authz/route-manifest.ts` & `apps/web/src/lib/routes.ts`):**
   - Every new `page.tsx` or `route.ts` under `apps/web/src/app` (outside `dev/`) MUST be added to `ROUTE_MANIFEST` (`apps/web/src/lib/routes.test.ts` fails if disk routes drift from `ROUTE_MANIFEST`).

3. **Authorization Matrix (`apps/web/test/authz/authz.matrix.ts`):**
   - Add an `AuthzMatrixRow` entry matching the action or route `key` across all 9 canonical fixtures (`anon`, `stuG1`, `stuG2`, `stuG3`, `stuJ1`, `caG`, `presG`, `caJ`, `sa`).
   - For read endpoints and pages returning DB data, populate `forbiddenKeys` per `Audience` (`anonymous`, `self`, `members`, `campus_admin_student`, `campus_admin_staff`, `super_admin`).
   - Run `pnpm test:authz` — it auto-imports `apps/web/src/app/api/**/route.ts` and `apps/web/src/lib/*actions*.ts` and fails on any missing action/route row or exposed `forbiddenKeys`. Use `tamper` from `@campus-msot/core/authz/testing` to test ID tampering in path, query, JSON body, FormData, and Requests.

4. **DAL & Field Projector (`@campus-msot/core/dal`, `packages/core/src/authz/fields.ts`):**
   - `apps/web` MUST NEVER import `@campus-msot/db` or `packages/db` (enforced by ESLint `no-restricted-imports` and `apps/web/src/lib/dal-boundary.test.ts`). Add all queries as functions in `@campus-msot/core/dal` taking a branded `Scope` as their first argument.
   - Register any new entity/columns in `FIELD_REGISTRY` with `maxAudience`, `defaultAudience`, `sensitive`, and `selfVisible`, and run rows through `project(row, entity, scope.audience)`.
   - Never add binary uploads; validate external HTTPS URLs via `safeHttpsUrl` (`@campus-msot/core/validation/url`).

## Route zones, guards, and security headers

- **`apps/web/src/proxy.ts`:** Redirects only (no DB authorization logic):
  - Reserved practice paths (`RESERVED_PRACTICE_ROUTES`: `/practice/*`, `/ide`, `/ide/*`, `/mock-tests*`, `/contests*`, `/learn*`) -> `307 /practice`.
  - Unauthenticated requests (no `msot.session_token` cookie) to `PRIVATE_ZONE_PREFIXES` (`/app`, `/admin`, `/hq`) -> `307 /login?next=<safe relative path>` via `buildLoginRedirectPath()`.
  - Sets `x-request-id`, `x-nonce`, `x-pathname`, per-request nonce `Content-Security-Policy` (no `'unsafe-inline'` in `script-src`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `X-Frame-Options: DENY`, `Strict-Transport-Security` (production), and `X-Robots-Tag: noindex, nofollow` + `Cache-Control: private, no-store` on `/app/**`, `/admin/**`, `/hq/**`, `/api/**`.
- **Zone layouts & server guards (`apps/web/src/lib/zone-guards.ts`):**
  - `/app`: `checkMemberZoneAccess()` -> `getServerViewer()` (redirects Super Admin missing TOTP to `/mfa/setup`) -> `can(viewer, "profile:read_own")`; non-exempt sub-routes check `ProfileIncomplete` (redirects to `/app` until Phase 10 adds `/app/onboarding`; exempt: `/app/onboarding`, `/app/me/settings`).
  - `/admin`: `checkAdminZoneAccess()` -> requires active `campus_admin` grant + `can(viewer, "students:read", { campusId })` + `scopeFor`.
  - `/hq`: `checkHqZoneAccess()` -> requires `super_admin` with TOTP satisfied + `can(viewer, "tenancy:manage")` + `scopeFor`.

## Public route list (Phase 5 baseline)

Defined in `PUBLIC_ROUTES` (`apps/web/src/lib/routes.ts`) and indexed selectively via `apps/web/src/app/robots.ts` & `sitemap.ts`:

- Core informational pages (`PublicShell`): `/`, `/campuses/[slug]` (active campuses only, public fields via `ANONYMOUS_VIEWER` projector), `/practice` (honest placeholder, zero interactive controls), `/about`, `/help`, `/privacy`, `/terms` (all four info/legal pages carry the `"Draft, pending owner and legal review (OQ-24)."` banner).
- Public auth pages (`PublicShell`): `/activate`, `/activate/verify` (Phase 6), `/login`, `/forgot-password`, `/reset-password`, `/set-password`, `/mfa/setup`, `/mfa/verify`, `/reauth`.
- Deferred public routes NOT yet added: `/events` (Phase 19), legacy URL redirects (Phase 25).

## Interview Practice boundary (ADR-0006)

- Recorded in `docs/adr/0006-interview-practice-boundary.md`.
- `/practice` is public and contains no interactive IDE, mock-test, contest, or question controls. All `RESERVED_PRACTICE_ROUTES` issue `307 /practice`.
- Future Interview Practice code must live in `(practice)` route group + `packages/practice`, must remain public-only (member overlays only via `no-store` member API calls), must not import member/student DAL functions directly, and must never weaken `/app`, `/admin`, `/hq`, or `/api` guards.

## Commands to resume

```sh
docker compose up -d && docker compose ps
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build   # CHECKS
pnpm test:authz                                                                 # AUTHZ matrix harness
pnpm e2e                                                                        # dev + production Playwright
pnpm db:reset:local && pnpm db:migrate && pnpm db:seed:dev && pnpm test         # DB-CHECKS
```

## Warnings for Phase 6+

- **Client IP trust:** `extractClientIp` trusts `x-real-ip` / `x-forwarded-for` as sent, so per-IP limits are bypassable without a trusted proxy. Decide with hosting (Phase 24/25).
- **E2E users without a student row** land on `/app` (permission page) after login; tests that need the "Signed in as" header must visit `/` explicitly. Next's route announcer is also `role="alert"`, so filter alerts by text in E2E.
- **Phase 7:** staff invites can reuse the `serverProvisioning` instance; admin deactivation must call `revokeAllSessionsForUser` (a disabled user otherwise keeps live sessions until expiry).
- **Phase 10:** change the post-activation redirect in `apps/web/src/lib/activation-actions.ts` and the profile-gate redirect in `zone-guards.ts` to `/app/onboarding`; fold the Settings link under the "Me" tab.
- **Before production:** OQ-01 (student email domains) and OQ-02 (activation policy).

- **Pre-existing external dev server on port `3000`:** Stop any user-started `next dev` process on port `3000` (which holds `apps/web/.next/dev/lock`) before running full `pnpm e2e`, or `e2e/gallery.spec.ts` will fail to start the dev webServer. Without stopping it, run non-gallery specs with `E2E_PORT=3000 pnpm exec playwright test ...`.
- **Login rate-limit bucket across repeated E2E runs:** Reset `campus_msot_dev` with `pnpm db:reset:local && pnpm db:migrate && pnpm db:seed:dev` (or vary `x-forwarded-for` in new E2E specs) so repeated test runs do not exhaust the 30/15m IP login bucket.
- **`ProfileIncomplete` exempt routes:** Phase 10 must update `checkMemberZoneAccess()` redirect target from `/app` to `/app/onboarding` when `/app/onboarding` is created (`apps/web/src/lib/zone-guards.ts`).
- Carried forward: `@campus-msot/db/migrate` stays separate from `@campus-msot/db`; `apps/web` uses `@campus-msot/core/dal` only; `role_assignment` DELETE/TRUNCATE stays revoked from `campus_app`.
