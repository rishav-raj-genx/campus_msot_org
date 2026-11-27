# Campus MSOT

The single web portal for every Mirai School of Technology campus: a member portal for verified
students, a Campus Admin console, a Mirai HQ console and public pages.

> **Status:** under construction. The repository is being built phase by phase. See
> [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md) for what exists today, [`plan.md`](plan.md)
> for the technical plan and [`prompts.md`](prompts.md) for the build phases.

## Prerequisites

| Tool    | Version                                             | Notes                                                                                                        |
| ------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Node.js | 24 (see `.nvmrc`); the app itself supports ≥ 20.9   | pnpm 11 needs Node ≥ 22 to run, so use Node 24 for development.                                              |
| pnpm    | 11.24.0 (pinned in `package.json` `packageManager`) | Enable with `corepack enable`; corepack then uses the pinned version automatically.                          |
| Docker  | Docker Desktop (or another engine) with Compose v2  | Runs PostgreSQL 17 and Mailpit locally. `psql` is not needed on the host: use `docker compose exec db psql`. |

## Getting started

```sh
corepack enable
pnpm install
cp .env.example .env          # local config; if port 5432 is taken, change POSTGRES_PORT and the URLs
docker compose up -d          # Postgres 17 + Mailpit
docker compose ps             # both services should show (healthy)
pnpm db:migrate               # apply SQL migrations to campus_msot_dev (as campus_owner)
pnpm db:seed:dev              # DEMO data for local development (idempotent)
pnpm exec playwright install chromium   # once, for pnpm e2e
pnpm dev                      # web on http://localhost:3000, worker heartbeat in the same terminal
```

Mailpit's inbox is at http://localhost:8025. `GET /api/health` returns `{ status, version, time }`.

### Database

On first start (empty volume), `infra/docker/postgres/init/` creates two roles and two databases:

| Role           | Used by                                          | Rights                                                    |
| -------------- | ------------------------------------------------ | --------------------------------------------------------- |
| `campus_owner` | `DATABASE_URL_MIGRATOR`: migrations, local reset | Owns `campus_msot_dev`, `campus_msot_test` and all tables |
| `campus_app`   | `DATABASE_URL`: the running app, seeds, tests    | `CONNECT` plus DML granted by migrations; **no DDL**      |

If your volume predates Phase 2, run the idempotent init script once:
`docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/01-campus-roles-and-databases.sql'`.

Integration tests (`*.int.test.ts`, part of `pnpm test`) use `campus_msot_test` through
`TEST_DATABASE_URL` (campus_app) and `TEST_DATABASE_URL_MIGRATOR` (campus_owner). The Vitest global
setup migrates it once per run; each test wraps its work in `withRollback` from
`@campus-msot/db/test-harness`. Start the database first with `docker compose up -d`.

## Workspace layout

```
apps/
  web/            Next.js 16 app: UI, Server Actions, route handlers (proxy.ts from Phase 5)
  worker/         Background worker: idle heartbeat now, pg-boss jobs from Phase 11
packages/
  config/         Shared tsconfig, ESLint and Prettier presets, Zod env loader (@campus-msot/config/env)
  core/           Domain logic; structured logger (@campus-msot/core/log)
  db/             Drizzle schema, SQL migrations (migrations/), seeds, test harness (test/)
  integrations/   Platform adapters and the shared HTTP client (empty until Phase 11)
infra/docker/     Local Postgres init script (campus roles and databases)
docs/adr/         Architecture decision records
e2e/              Playwright specs
```

## Commands

Commands marked **later** are planned (plan.md §7.4) but do not exist yet; the phase that adds them is
shown.

| Command                                      | Purpose                                                          | Available          |
| -------------------------------------------- | ---------------------------------------------------------------- | ------------------ |
| `pnpm install`                               | Install dependencies                                             | now                |
| `pnpm dev`                                   | Web app and worker together (start services with Compose first)  | now                |
| `pnpm -F web dev` / `pnpm -F worker dev`     | One app only                                                     | now                |
| `pnpm build`                                 | Production build of web (Next.js) and worker (esbuild bundle)    | now                |
| `pnpm format` / `pnpm format:check`          | Format with Prettier / check formatting                          | now                |
| `pnpm lint`                                  | ESLint over the whole workspace (type-aware)                     | now                |
| `pnpm typecheck`                             | Type-check every package and the root config files               | now                |
| `pnpm test` / `pnpm test:watch`              | Vitest unit + integration tests (integration needs the DB)       | now                |
| `pnpm test path/to/file.test.ts`             | One test file (pnpm 11 passes `--` through, so omit it)          | now                |
| `pnpm e2e`                                   | Playwright: dev server (gallery, axe, 390 px) + production build | now                |
| `docker compose up -d` / `docker compose ps` | Start / check local Postgres and Mailpit                         | now                |
| `pnpm db:generate`                           | Generate a SQL migration from the Drizzle schema (review it!)    | now                |
| `pnpm db:migrate [--test]`                   | Apply pending migrations as campus_owner (`--test`: test DB)     | now                |
| `pnpm db:reset:local [--test]`               | Drop and recreate the schema of a local `_dev`/`_test` DB only   | now                |
| `pnpm db:seed:dev [--test]`                  | Idempotent DEMO data (`.test` emails), never for production      | now                |
| `pnpm db:seed:prod-bootstrap [--test]`       | Settings defaults only; never users, students or campuses        | now                |
| `pnpm bootstrap:super-admin --email <email>` | Create the first Super Admin (run on the server only)            | **later**: Phase 4 |
| `pnpm test:authz`                            | Generated authorization-matrix tests                             | **later**: Phase 5 |

`pnpm e2e` starts two servers itself: `next dev` on 3100 with `ENABLE_DEV_ROUTES=true` (smoke,
theme, `/dev` gallery axe scans, keyboard paths, screenshots at 390/768/1024/1440 px written to
`test-results/gallery/`) and a production build on 3200 (`/dev/*` must return 404). Locally it runs
`pnpm -F web build` first; CI builds in an earlier step.

**Component gallery.** Set `ENABLE_DEV_ROUTES=true` in `.env` and open
http://localhost:3000/dev/components and `/dev/shells`. It never exists in production builds.

The standard check set run after every change is
`pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build`; CI
(`.github/workflows/ci.yml`) runs the same, plus the E2E job.

## Conventions

- TypeScript `strict` everywhere, with `noUncheckedIndexedAccess`; shared base in
  `packages/config/tsconfig.base.json`.
- One ESLint pass from the root (`eslint.config.js`) using the shared presets in
  `packages/config/eslint.js` (`base` everywhere, `nextjs` for `apps/web`).
- Unit tests are `*.test.ts` next to the code; integration tests are `*.int.test.ts` (real Postgres).
- Prettier settings live in `packages/config/prettier.js`. `plan.md`, `prompts.md` and the
  Next.js-generated `apps/web/AGENTS.md` are excluded from formatting.
- pnpm 11 blocks dependency install scripts by default. Any package that needs one must be approved
  explicitly under `allowBuilds` in `pnpm-workspace.yaml` (currently only `esbuild`).
- One `.env` at the repo root serves the web app, the worker and Docker Compose. Secrets never go into
  version control: only `.env.example` (with no secret values) is committed.
- Architecture decisions are recorded in `docs/adr/`; agent instructions are in `CLAUDE.md`.
