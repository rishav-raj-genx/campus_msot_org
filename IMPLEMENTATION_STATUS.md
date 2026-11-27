# Implementation Status: Campus MSOT

|                    |                                                                                                                                                      |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Overall status** | **Phase 3 PASS.** Monorepo, data core and the frontend foundation (design system, shells, dev gallery) in place; no product features yet.            |
| **Last updated**   | 2026-11-27 (Phase 3 final audit, Prompt 3.5)                                                                                                         |
| **How to proceed** | Open a **new Claude Code chat** and paste the **Phase 4 Kickoff prompt (4.1)** from `prompts.md`. One phase per chat. Read `PHASE_HANDOFF.md` first. |

## Phase list

| #   | Phase                                                      | Status      | Size |
| --- | ---------------------------------------------------------- | ----------- | ---- |
| 1   | Repository baseline and monorepo foundation                | **PASS**    | M    |
| 2   | Data architecture core                                     | **PASS**    | M    |
| 3   | Frontend foundation (design system and shells)             | **PASS**    | M    |
| 4   | Authentication core                                        | NOT STARTED | L    |
| 5   | Authorization core and route boundaries                    | NOT STARTED | L    |
| 6   | Student activation and session management                  | NOT STARTED | M    |
| 7   | HQ structure and admin management                          | NOT STARTED | M    |
| 8   | Student records management and CSV export framework        | NOT STARTED | M    |
| 9   | Student CSV import                                         | NOT STARTED | M    |
| 10  | Onboarding gate and profile editing                        | NOT STARTED | M    |
| 11  | Integration framework, worker and Codeforces               | NOT STARTED | M    |
| 12  | GitHub integration and Open Source Tracker                 | NOT STARTED | L    |
| 13  | Work items, verification queue and notifications           | NOT STARTED | L    |
| 14  | Manual platform stats and programming leaderboards         | NOT STARTED | M    |
| 15  | Academic records and assessment scores                     | NOT STARTED | L    |
| 16  | Readiness engine, configuration and ranks                  | NOT STARTED | L    |
| 17  | Student dashboard and quarterly snapshots                  | NOT STARTED | M    |
| 18  | Opportunities (manual)                                     | NOT STARTED | M    |
| 19  | Events, clubs, public events page and landing cards        | NOT STARTED | S–M  |
| 20  | Student directory and profile view                         | NOT STARTED | M    |
| 21  | Campus Admin overview, follow-up, team and activity        | NOT STARTED | M    |
| 22  | HQ overview, cross-campus comparison and reports           | NOT STARTED | M    |
| 23  | PDF exports and export completion                          | NOT STARTED | M    |
| 24  | Security, privacy, performance and accessibility hardening | NOT STARTED | L    |
| 25  | Release readiness and final system acceptance              | NOT STARTED | M    |

**Deferred** (not part of the current build):

- the Interview Practice milestone (prompts.md §12);
- automated opportunity ingestion (prompts.md §13);
- the conditional automated LeetCode and CodeChef adapters.

## Phase entries

### Phase 3: Frontend foundation (PASS, 2026-11-27)

**Owner decision.** OQ-26 (brand assets) not required: the legacy indigo (`#4f46e5`, dark `#6366f1`) is
the placeholder brand (recorded at Prompt 3.1).

**Prompts completed (evidence).**

| Prompt | Result | Evidence                                                                                                                                                                           |
| ------ | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.1    | READY  | git matched handoff (83 D, 2 M, HEAD `9b79ad9`); DB-CHECKS exit 0 with DEMO banner; CHECKS exit 0 (165 tests); `pnpm e2e` 4/4; schema constraint tests 40/40.                      |
| 3.2    | Done   | Contrast test passes for every listed pair in both themes; no-flash Playwright spec passes against dev and `next start`; CHECKS exit 0 (351 tests).                                |
| 3.3    | Done   | 76 component tests (keyboard paths, 14 axe assertions) + 37 node tests incl. 23 SafeExternalLink/URL rejection cases; CHECKS exit 0 (464 tests).                                   |
| 3.4    | Done   | ListQuery round-trip and strict/lenient tests (28); DataTable, shells, filters tests; E2E axe 0 serious/critical, 20 screenshots, `/dev/*` 404 in production; CHECKS exit 0 (518). |
| 3.5    | PASS   | Audit A1–A13 below.                                                                                                                                                                |

**Acceptance criteria.**

| ID      | Met | Evidence                                                                                                                                                                             |
| ------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P3-AC-1 | Yes | `apps/web/src/app/tokens.test.ts`: semantic, readiness and data-state tokens (fg/bg/border) in both themes; text ≥ 4.5:1, borders/focus ring ≥ 3:1 (166 pair checks).                |
| P3-AC-2 | Yes | Every 3.3 component has tests in `components/ui/*.test.tsx`, including dialog trap/restore, tabs, menus, radios, checkbox, tooltip, toast.                                           |
| P3-AC-3 | Yes | `data-table.test.tsx` (server pagination, sort with aria-sort, column visibility, card mode); `packages/core/src/list/list.test.ts` (URL round-trip).                                |
| P3-AC-4 | Yes | Shells render only in `/dev/shells/*`; `e2e/prod-only.spec.ts`: `/dev`, `/dev/components`, `/dev/shells`, `/dev/shells/member` → 404; `/app`, `/admin`, `/hq` → 404 without a shell. |
| P3-AC-5 | Yes | `e2e/gallery.spec.ts`: axe (WCAG 2.0–2.2 A/AA tags) 0 serious/critical on 5 pages × light/dark × desktop/390; screenshots 390/768/1024/1440 in `test-results/gallery/`.              |
| P3-AC-6 | Yes | CHECKS exit 0; `pnpm e2e` exit 0 (final run below).                                                                                                                                  |

**Deliverables.**

- Tokens (`apps/web/src/app/globals.css`): legacy tokens unchanged; brand roles (`primary-solid`,
  `on-primary`, `accent-text`), surfaces/elevation, `border-strong`, `focus-ring`; `success`, `warning`,
  `danger` (+`danger-solid`), `info`, `neutral`; readiness `ready`/`almost`/`needs-work`; data states
  `state-ok/stale/failed/pending/not-linked` (aliases). All mapped via `@theme inline`. Type scale
  12–36 only; radius `control` 6 px / `card` 10 px; tabular numerals; global `:focus-visible` ring.
- Theme: Geist via `next/font/google` (self-hosted); `THEME_SCRIPT` in `<head>`, `ThemeSync`,
  `ThemeToggle` (`lib/theme.ts`).
- Components (`apps/web/src/components/ui`): Button, FormField/Input/Textarea/Select/Checkbox/RadioGroup,
  FormStatusMessage/SubmitButton (+ `lib/form-state.ts`), Modal/Drawer/DialogClose, ConfirmDialog,
  DropdownMenu (+CheckboxItem), Tabs, Tooltip, Toaster/useToast, StatusChip, DataStateBadge, StatTile,
  EmptyState, ErrorState, PermissionDenied, Skeleton/SkeletonText/LoadingRegion, SafeExternalLink,
  ThemeToggle, DataTable, Pagination, FilterBar/FilterDrawer/AppliedFilterChips, icons.
- Shells (`apps/web/src/components/shells`): PublicShell, MemberShell, AdminShell, HqShell, `nav-config.ts`.
- Core: `@campus-msot/core/list` (ListQuery), `@campus-msot/core/url` (safe external URL).
- App: `error.tsx`, `global-error.tsx`, `not-found.tsx`; `/dev` gallery (`components`, `shells/[shell]`)
  with a guarded demo server action; `lib/dev-routes.ts`, `lib/use-url-list-query.ts`, `lib/format-time.ts`.
- Tests/tooling: Vitest `dom` project (jsdom, `apps/web/test/setup-dom.ts`, `apps/web/test/axe.ts`);
  Playwright dev + production servers, `production` project, `e2e/global-setup.ts` warm-up.

**Commands and results (final audit run, 2026-11-27).**

| Command                                                                                  | Result                                                                                                           |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `docker compose ps`                                                                      | db and mailpit healthy                                                                                           |
| CHECKS                                                                                   | exit 0; prettier clean, eslint clean, typecheck ok, 32 files / 518 tests, build ok (`/dev/*` prerendered as 404) |
| `pnpm e2e`                                                                               | exit 0; 50 passed, 2 skipped (desktop-only tests in the mobile project): 12 production, 20 axe scans             |
| A7 scans (TODO/placeholder/mock outside `/dev`, unlabelled controls, colour-only status) | none found                                                                                                       |
| A10 secret scan                                                                          | none                                                                                                             |
| `pnpm audit --prod`                                                                      | no known vulnerabilities                                                                                         |

**Tests.** Passed 518 Vitest (unit + DOM 453, integration 65) and 50 Playwright. Failed: none. Not run:
CI on GitHub (not pushed, G13). Note: Phase 2 listed "integration 66"; its own breakdown sums to 65 and
the integration files are unchanged, so the totals are consistent (165 = 100 unit + 65 integration).

**Known defects.** None open. `pnpm audit` (dev) reports one moderate advisory, esbuild ≤ 0.24.2 via
`drizzle-kit` → `@esbuild-kit` (Phase 2 dependency, dev only).

**Decisions and deviations.**

- Legacy dark `--primary` `#6366f1` is 4.47:1 with white text, so solid fills use `--primary-solid`
  (`#4f46e5` in both themes) and dark accent text uses `#818cf8`. Legacy values are unchanged.
- Tailwind's font-size scale is replaced by the plan's 12/14/16/20/24/30/36 (no `text-lg`, `text-5xl`).
- No root `loading.tsx`: it made dynamic routes stream with status 200 before `notFound()` (caught by
  the production 404 test). Zones add segment `loading.tsx` files built from LoadingRegion + Skeleton.
- Native `<select>` for Select; ConfirmDialog is Radix Dialog with `role="alertdialog"`.
- TanStack Table v9 is internal to DataTable; callers pass `DataTableColumn` (id = sort key).
- Planned nav entries are never links; they render only in the gallery as "(planned)" text.
- Absolute times render in `Asia/Kolkata` with "IST"; relative times take a `now` prop for SSR parity.
- `pnpm e2e` now builds the web app locally before starting the production server (~20 s extra).
- No icon library: 23 inline SVG icons.

**Dependencies added (G10).** Runtime: Radix dialog/dropdown-menu/tabs/toast/tooltip/visually-hidden,
clsx, tailwind-merge, @tanstack/react-table 9.3.1 (all MIT); zod in web (already in workspace). Dev:
@testing-library/react/dom/user-event/jest-dom, jsdom (MIT), axe-core and @axe-core/playwright
(MPL-2.0, test-only); vitest/jsdom also declared in web so jest-dom augments the same Vitest copy.

**Owner inputs needed.** None for Phase 4 beyond plan items (OQ-22 email provider when Phase 4 needs it).

**Setup actions.** `pnpm install`; set `ENABLE_DEV_ROUTES=true` in `.env` to browse the gallery locally.
No migrations or seeds changed.

**Next phase.** Phase 4, Authentication core. Prerequisites: Phase 3 PASS (met).

### Phase 2: Data architecture core (PASS, 2026-11-27)

**Prompts completed (evidence).**

| Prompt | Result | Evidence                                                                                                                                                                                                                |
| ------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2.1    | READY  | Git state matched the handoff (83 D, HEAD `9b79ad9`); Phase 1 re-verified: compose healthy, CHECKS exit 0 (30 tests), `pnpm e2e` 4/4, `/api/health` 200 no-store, env tests 9/9.                                        |
| 2.2    | Done   | Roles + DBs created (init script idempotent, fresh-volume run verified); reset → migrate on dev and test exit 0; CLI guard refused remote host, wrong DB name, `?host=` override; DDL by `campus_app` denied (7 cases). |
| 2.3    | Done   | 14 tables via migrations 0001 (generated) + 0002 (triggers, grants); 40 constraint/trigger tests pass on freshly reset DBs; `drizzle-kit generate` reports no drift; `drizzle-kit check` ok.                            |
| 2.4    | Done   | `seed:dev` twice → identical counts (300 students …); prod-bootstrap on fresh `_test` DB → 9 settings, 0 students/domains/campuses, rerun inserts 0; scoped helpers refuse without `campusIds`.                         |
| 2.5    | PASS   | Audit A1–A13 below; README fresh-setup trace on a new volume passed (migrate, seed, 165/165 tests).                                                                                                                     |

**Deliverables.**

- DB roles `campus_owner` (owns `campus_msot_dev` / `campus_msot_test`, runs migrations) and `campus_app`
  (CONNECT + DML via default privileges, no DDL, audit_log INSERT/SELECT only):
  `infra/docker/postgres/init/01-campus-roles-and-databases.sql` (pure psql, `\getenv` passwords,
  idempotent). Compose passes `CAMPUS_OWNER_PASSWORD` / `CAMPUS_APP_PASSWORD` (dev defaults);
  `POSTGRES_DB` is now `postgres`. CI runs the same script in its service container.
- `packages/db`: Drizzle 0.45 schema (`src/schema/*`), pools (`createPool`, `createDb`, `getDb`,
  `closeDb`), `runMigrations`, guarded `resetLocalDatabase`, URL guard (`assertLocalDisposableDatabase`),
  `newId()` (UUID v7), `withTransaction`, campus-scoped helpers (`listCampusStudents`,
  `countCampusStudents`, `getCampusStudent`, `listCampusBatches`, `listCampusSections`,
  `campusCondition`, `assertCampusScope`), seeds (`seed/`), CLI helpers (`scripts/target.ts`, export
  `./cli`), integration harness (`test/`, export `./test-harness`).
- Migrations: `0000_extensions_and_privileges` (citext, pg_trgm, schema USAGE, default DML grants),
  `0001_core_schema` (generated), `0002_core_triggers_and_grants` (updated_at triggers, enrolment
  scope triggers, audit_log REVOKE).
- `packages/core/settings`: typed registry (9 keys, Zod schema + default each), `getSetting`,
  `setSetting`, `bootstrapSettings`; CLI `packages/core/scripts/seed-prod-bootstrap.ts`.
- Root scripts `db:generate`, `db:migrate`, `db:reset:local`, `db:seed:dev`, `db:seed:prod-bootstrap`
  (each takes `--test`). Vitest `integration` project (global setup migrates once; `withRollback` per
  test). Env: new `TEST_DATABASE_URL_MIGRATOR`; `.env.example`, README, CLAUDE.md, ADR-0002 updated.

**Commands and results (final audit run, 2026-11-27).**

| Command                                                                       | Result                                                                   |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `docker compose up -d`                                                        | exit 0; db and mailpit healthy (db on 127.0.0.1:5433 locally)            |
| DB-CHECKS (`db:reset:local && db:migrate && db:seed:dev`, then `pnpm test`)   | exit 0; 11 files, 165 tests passed                                       |
| `db:reset:local --test && db:migrate --test && db:seed:prod-bootstrap --test` | exit 0; `{ settingsInserted: 9 }`; SQL: student 0, domains 0, campus 0   |
| CHECKS                                                                        | exit 0; prettier clean, eslint clean, typecheck ok, 165 tests, build ok  |
| `pnpm e2e`                                                                    | 4 passed                                                                 |
| A5 README trace on a fresh volume (separate compose project, port 55432)      | init script ran; migrate + seed ok; `pnpm test` 165/165; project removed |
| A6 psql as `campus_app`                                                       | audit_log UPDATE/DELETE/TRUNCATE denied; CREATE/ALTER/DROP TABLE denied  |
| `pnpm db:generate` (drift probe) / `drizzle-kit check`                        | "No schema changes" / "Everything's fine"                                |
| actionlint 1.7.12 on `ci.yml`                                                 | 0 errors                                                                 |

**Tests.**

- Passed: 165. Unit 99 (env 9, logger 21, URL guard 33, newId 3, scoped helpers 19, settings registry 14);
  integration 66 (harness + DDL denial 12, schema constraints/triggers 40, seeds/tx/scoped 6, settings
  store 5, prod-bootstrap 2). E2E 4.
- Failed: none.
- Not run: CI on GitHub (not pushed, G13).

**Known defects.** None open.

**Decisions and deviations.**

- Init script stays under `infra/docker/postgres/init/` (plan.md §7.4), not `docker/`.
- UUID v7 generated in the app (`uuid` 14): PostgreSQL 17/16 have no native `uuidv7()`. No DB default
  for ids, so an insert without an id fails loudly.
- `batch_status` = active/graduated/archived; `field_audience` = members/campus_admin/super_admin
  (plan.md gives no values). `batch` unique uses `NULLS NOT DISTINCT`.
- `audit_log`: `at` instead of created/updated_at (append-only); no FKs so rows outlive purged users.
- Enrolment triggers enforce "section ∈ batch" always and "batch ∈ student's campus" for active rows
  (inactive rows are transfer history), plus reverse-side checks on student/batch/section moves.
- Settings registry excludes domains, scoring/category thresholds and OSS policy (own tables) and
  deferred items (runner limits, anonymous retention, opportunity-source cadence).
- `seed:prod-bootstrap` CLI lives in `@campus-msot/core` (core owns the registry; db must not import
  core). DEMO students are `invited`; DEMO handles are never ownership-verified.
- Role names `campus_owner` / `campus_app` are referenced by migrations: production must use them.

**Owner inputs needed.** None for Phase 3. Still open from the plan: OQ-01 (production domains),
OQ-02b (campus names; "Rathinam · Bangalore (confirm)"), OQ-03 (roll-number uniqueness).

**Setup, migration and seed actions.** Existing volumes from Phase 1: run the init script once
(command in README "Database"). Then `pnpm db:migrate && pnpm db:seed:dev`. The old empty
`msot_dev` / `msot_test` databases on the local volume are unused and were left in place.

**Next phase.** Phase 3, Frontend foundation. Prerequisites: Phase 1 PASS and Phase 2 PASS (met).

### Phase 1: Repository baseline and monorepo foundation (PASS, 2026-11-27)

**Owner decision.** OQ-17 answered at Prompt 1.1: _proceed with the new monorepo at the repo root;
legacy code stays recoverable from commit `9b79ad9`_. No legacy file was restored, deleted or committed.

**Prompts completed (evidence).**

| Prompt | Result | Evidence                                                                                                                    |
| ------ | ------ | --------------------------------------------------------------------------------------------------------------------------- |
| 1.1    | READY  | Baseline matched (84 D, 3 untracked docs); Node v24.19.0, pnpm 11.24.0, Docker 29.9.3 / Compose v5.7.0; OQ-17 answered.     |
| 1.2    | Done   | `pnpm install` created `pnpm-lock.yaml`; `format:check`, `lint`, `typecheck` exit 0.                                        |
| 1.3    | Done   | CHECKS exit 0; `pnpm dev`: `GET /` 200 with heading, `GET /api/health` 200 JSON; worker exits 0 on SIGTERM and SIGINT.      |
| 1.4    | Done   | `docker compose ps`: db and mailpit healthy; CHECKS exit 0; `pnpm e2e` 4/4; actionlint 1.7.12: 0 errors; secret scan clean. |
| 1.5    | PASS   | Clean-state run in a fresh-clone copy (frozen install, CHECKS, E2E) plus the full flow trace below.                         |

**Deliverables.**

- Root: `package.json` (scripts, `packageManager: pnpm@11.24.0`, `engines.node >=20.9`),
  `pnpm-workspace.yaml` (`allowBuilds: { esbuild: true }`), `pnpm-lock.yaml`, `tsconfig.json`,
  `eslint.config.js`, `vitest.config.ts`, `playwright.config.ts`, `.editorconfig`, `.nvmrc` (24),
  `.prettierignore`, `.gitignore` (extended), `README.md`, `CLAUDE.md`, `.env.example`,
  `docker-compose.yml`, `.github/workflows/ci.yml`.
- `apps/web`: Next.js 16.4.6 + React 19.3.1, Tailwind v4 with the legacy tokens, honest "under
  construction" `/`, `GET /api/health` → `{ status, version, time }`, env validation in
  `instrumentation.ts`.
- `apps/worker`: structured "worker idle" heartbeat, fail-fast env, graceful SIGTERM/SIGINT shutdown;
  tsx in dev, esbuild bundle in production.
- `packages/config`: `tsconfig.base.json`, ESLint presets (`base`, `nextjs`), Prettier config, Zod env
  loaders `loadServerEnv` / `loadPublicEnv` (`@campus-msot/config/env`).
- `packages/core`: pino logger with key redaction (`@campus-msot/core/log`).
- `packages/db`, `packages/integrations`: empty skeletons (nothing exported yet).
- `infra/docker/postgres/init/01-create-test-database.sql`, `e2e/smoke.spec.ts`, `docs/adr/0001–0005`,
  `PHASE_HANDOFF.md`, this file.

**Commands and results (final audit run, 2026-11-27).**

| Command                                                       | Result                                                         |
| ------------------------------------------------------------- | -------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` (fresh-clone copy)           | exit 0                                                         |
| `docker compose up -d` → `docker compose ps`                  | db (Postgres 17.12) healthy; mailpit (v1.34.0) healthy         |
| CHECKS (`format:check && lint && typecheck && test && build`) | exit 0 in the repo and in the fresh-clone copy                 |
| `pnpm e2e`                                                    | 4 passed (desktop-chromium and mobile-390; dev and CI modes)   |
| `pnpm dev` + curl                                             | `/` 200 (heading present); `/api/health` 200, 3 keys, no-store |
| worker start → SIGTERM                                        | exit 0, "worker stopping" → "worker stopped" logged            |
| `docker run rhysd/actionlint` on `.github/workflows/ci.yml`   | 0 errors                                                       |
| `rg -n "TODO\|FIXME\|XXX\|lorem\|mock" apps packages`         | no matches                                                     |

**Tests.**

- Passed: 30 unit tests. Env loader, 9 tests: valid, missing, invalid, production rules, no value
  echo, public/server separation. Logger, 21 tests: key matching, nested/array/cycle redaction, child
  bindings, levels. Plus 4 E2E (2 specs × 2 viewports).
- Failed: none.
- Not run: integration tests (none exist until Phase 2); CI workflow not executed on GitHub (not
  pushed, G13).

**Known defects.** None open.

**Decisions and deviations.**

- **ESLint 9**, not 10: `eslint-config-next@16.4.6` depends on React, jsx-a11y and import plugins that
  do not support ESLint 10.
- **TypeScript 6.0.3**, not 7: typescript-eslint supports only `<6.1`.
- **Single-file test command** is `pnpm test path/to/file.test.ts`; pnpm 11 passes `--` through
  literally, so plan.md §7.4's `pnpm test -- path` runs every test.
- **One root `.env`** for web, worker and Compose. Next.js reads only `apps/web/.env*`, so
  `next.config.ts` loads the root file with `process.loadEnvFile`, which never overrides existing
  variables.
- **PostgreSQL 17** locally and in CI. Production needs ≥ 16.
- **UI components in `apps/web/src/components/ui`** (ADR-0001).
- **`README.md` path reused:** the legacy root README (one line, `# campus_msot_org`) was among the
  deleted files. Prompt 1.2 required a new root README, so git shows `M README.md` instead of `D`.
  No legacy content was restored.
- `apps/web/AGENTS.md` is generated by `next dev` (Next 16 docs warning) and kept.
- `IMPLEMENTATION_STATUS.md` was reformatted by Prettier (whitespace only) in Prompt 1.2 before this
  rewrite.

**Owner inputs needed.** None for Phase 2. Optional: tag `9b79ad9` as `legacy-v0` (plan.md T0.1).

**Setup, migration and seed actions.** `cp .env.example .env` (change `POSTGRES_PORT` and the URLs if
5432 is taken), `docker compose up -d`, `pnpm exec playwright install chromium`. No migrations or
seeds exist yet.

**Next phase.** Phase 2, Data architecture core. Prerequisites: Phase 1 PASS (met); Docker running
with the Compose services healthy.
