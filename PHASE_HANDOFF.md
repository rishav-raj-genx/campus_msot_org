# Phase handoff (latest)

**From:** Phase 8, Student records management and CSV export framework: **PASS** (2026-11-27).
**To:** Phase 9, Student CSV import (start a new chat with Prompt 9.1)
**Work interrupted?** No. There is no partial resume point.

## Phase 8 interfaces (added or changed)

- **Shared `ListDefinition` & Filters (`@campus-msot/core/list`):**
  - `define.ts` & `students.ts`: browser-safe `STUDENT_LIST_DEFINITION`, `STUDENT_LIST_FILTERS`, `DEFAULT_ACTIVE_STUDENT_STATUSES`, `STUDENT_LIST_SORT_KEYS`. Shared by UI URL hooks (`apps/web/src/lib/use-url-list-query.ts`), paginated SQL queries, and CSV exports.
- **DAL (`@campus-msot/core/dal`):**
  - `students.ts`: `listStudents(scope, listQuery)`, `listStudentsUnpaginated(scope, query)`, `getStudentFilterOptions(scope, { campusId? })`.
  - `student-management.ts`: `createStudent`, `updateStudent`, `deactivateStudent`, `reactivateStudent`, `resendStudentActivation`, `transferStudent`, `getStudentDetail`, `listStudentActivity`, `listTransferTargets`, `listCampusBatchesWithSections`.
- **Auth & Authz (`@campus-msot/core/{auth,authz}`):**
  - `auth/activation.ts`: extracted `issueAndSendStudentActivation` and added rate-limited `resendStudentActivationForAdmin`.
  - `authz/route-handler.ts`: added `RoutePolicyEvalContext` (`request: Request`) passed to `routeHandler` policies.
  - `authz/route-manifest.ts`: registered `route.admin.students`, `route.admin.students_new`, `route.admin.student_detail`, `route.hq.students`, `route.hq.students_new`, `route.hq.student_detail`, `api.exports.csv`.
- **Streaming CSV Export Framework (`@campus-msot/core/exports`):**
  - `csv.ts`: `createCsvStream` (`csv-stringify`, UTF-8 BOM `0xEF 0xBB 0xBF`, `+05:30` IST ISO-8601 dates, `' ` prefix formula-injection escaping for `=`, `+`, `-`, `@`, `\t`, `\r`, CR/LF quoting, `50_000` synchronous row cap).
  - `define.ts`: `registerExportList`, `getExportList`, `getRegisteredExportLists`, `parseExportSearchParams`, `executeCsvExport`, `filterExportColumnsByAudience`.
  - `students.ts`: `STUDENTS_EXPORT_LIST` (`key: "students"`, `module: "students"`).
- **Web actions, APIs & UI (`apps/web`):**
  - `lib/student-actions.ts`: `student.{create,update,deactivate,reactivate,resend_activation,transfer}` (`webAction` + form adapters) + secondary `role.revoke` audits when deactivating/transferring a student holding a `campus_admin` grant.
  - `lib/api-exports.ts` & `app/api/v1/exports/[list]/route.ts`: `GET /api/v1/exports/[list].csv?{filters}` wrapped in `routeHandler()`, auditing `export.csv`.
  - `components/students/`: `StudentListView` (on `DataTable`/`FilterBar`/`FilterDrawer` with `exportSlot`), `StudentCreateForm`, `StudentDetailViewShell`, `StudentDetailTabs` (`Profile & Roster`, `Activity`), `student-detail-forms.tsx`.
  - `ADMIN_NAV` ("Students" → `/admin/students`) and `HQ_NAV` ("Students" → `/hq/students`) live.

## Repository state

- Branch `main`, HEAD `c53205d` (Phase 7 + Phase 8 work uncommitted in working tree per G13).
- New dependency: `csv-stringify` in `@campus-msot/core` (`pnpm-lock.yaml` updated).
- Local `.env` (git-ignored) and Docker Compose (`db` Postgres 17 on port 5433, `mailpit` on 1025/8025) running and healthy.

## How to register a new `ListDefinition` for CSV exports

1. **Define filters & query (`@campus-msot/core/list` + `@campus-msot/core/dal`):**
   - Author a browser-safe `defineList({ sortKeys, defaultSort, filters })` under `packages/core/src/list/`.
   - Export both the paginated DAL (`listX(scope, listQuery)`) and unpaginated DAL (`listXUnpaginated(scope, { filters, sort })`) under `packages/core/src/dal/`, sharing the exact same SQL `WHERE` / `ORDER BY` builders and `project(..., entity, scope.audience)`.
2. **Register the export (`packages/core/src/exports/`):**
   - Call `registerExportList({ key, module, list, filters, query, columns })` in a dedicated file under `packages/core/src/exports/` and re-export it from `packages/core/src/exports/index.ts`.
   - Give every column `{ key, header, audience, sensitive?, value }`. Columns are automatically gated by `filterExportColumnsByAudience(columns, scope.audience)`.
   - `GET /api/v1/exports/<key>.csv` resolves registered lists via `getExportList(key)` automatically (inheriting UTF-8 BOM, IST ISO-8601 timestamps, formula-injection escaping, `50_000` row cap, `exports:list` authz + `Scope` DS-1 enforcement, and `export.csv` audit logging).
3. **Wire `DataTable` `exportSlot` & Matrix tests:**
   - Pass `<a href={exportHref} download className={buttonClasses("secondary", "sm")}>Export CSV</a>` into `<DataTable exportSlot={...} />`, building query params via `listDef.toSearchParams(query)` with `page` and `pageSize` deleted.
   - Add integration tests covering unpaginated count, audience/campus scoping, escaping, and audit row verification.

## How to add a new student detail tab (Phases 11–15, 21)

1. **Extend tab union & panel props in `apps/web/src/components/students/student-detail-tabs.tsx`:**
   - Append the new tab key to `STUDENT_DETAIL_TABS` and add its corresponding `<TabsTrigger>` and `<TabsContent>` panel prop on `StudentDetailTabs`. Never add placeholder tabs before the owning phase delivers its DAL data.
2. **Enforce `Scope` + `FIELD_REGISTRY` in the page loader (`apps/web/src/lib/students-list.ts`):**
   - Fetch the tab's data inside a `Scope`-gated DAL function (`@campus-msot/core/dal`) and enforce audience-tiered projections / read-only boundaries (`campus_admin_student` vs `campus_admin_staff` vs `super_admin`; e.g., never render academic mutations on `/admin/students/[id]`).
3. **Pass `?tab=<key>` safely and test authz:**
   - Map `query.tab` explicitly against `STUDENT_DETAIL_TABS` in both `apps/web/src/app/admin/students/[id]/page.tsx` and `apps/web/src/app/hq/students/[id]/page.tsx` (falling back to `"profile"`), and verify cross-campus `404` and audience `forbiddenKeys` in `authz-matrix.int.test.ts`.

## How to add a new action, route, or field (Phase 5+)

1. Wrap Server Actions with `webAction({ key, module, policy, audit?, tags? }, zodSchema, handler)` and HTTP endpoints with `routeHandler(...)` (note `RoutePolicyEvalContext` provides `ctx.request` for query/path inspection inside policy).
2. Add every page/route to `ROUTE_MANIFEST` (`packages/core/src/authz/route-manifest.ts`) and `AuthzMatrixRow` (`apps/web/test/authz/authz.matrix.ts`), plus executable probes under `apps/web/test/authz/`.
3. Never import `@campus-msot/db` from `apps/web`; route all queries through `@campus-msot/core/dal` taking branded `Scope` first, and pass returned rows through `project(row, entity, scope.audience)`.

## Commands to resume

```sh
docker compose up -d && docker compose ps
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build   # CHECKS
pnpm test:authz                                                                 # AUTHZ matrix harness
pnpm e2e                                                                        # dev + production Playwright
pnpm db:reset:local && pnpm db:migrate && pnpm db:seed:dev && pnpm test         # DB-CHECKS
```

## Warnings for Phase 9+

- **Do not write duplicate student creation logic in Phase 9:** reuse/compose `createStudent` / normalization (`normalizeRollNo`, `normalizeEmail`, `assertAllowedStudentEmail`, `rollNoPattern`) and activation helpers cleanly under `@campus-msot/core/dal` & `@campus-msot/core/auth`.
- **Phase 10:** update post-activation redirect in `apps/web/src/lib/activation-actions.ts` and profile-gate redirect in `apps/web/src/lib/zone-guards.ts` to `/app/onboarding`.
- **Stop external port `3000` dev server before `pnpm e2e`** if one is running outside Playwright (`apps/web/.next/dev/lock` conflict in `e2e/gallery.spec.ts`).
- Carried forward: `@campus-msot/db/migrate` stays separate from `@campus-msot/db`; `role_assignment` DELETE/TRUNCATE stays revoked from `campus_app`.
