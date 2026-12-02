# Phase handoff: Prompt 18.4 complete → Prompt 18.5 final audit

Date: 2026-12-02 (Asia/Kolkata). Branch `phase-15-progress`, HEAD `2c71fc2`. Phases 1–17 are PASS; Phase 18 is IN PROGRESS until its final audit. The worktree retains uncommitted Phase 17 and Phase 18 changes. No commit, push, deployment, non-local database operation or new dependency was performed.

## Prompt 18.4 interfaces and acceptance

Migration 0033 adds `opportunity.lifecycle_status` and `opportunity.needs_review`, and renames the stored archive setting to `opportunities.autoArchiveDays` while preserving its prior value. Registry defaults are `opportunities.closingSoonDays=7` and `opportunities.autoArchiveDays=14`. `packages/core/src/opportunities/lifecycle.ts` derives upcoming, open, closing-soon and closed state, flags published no-deadline listings at 60 days, and auto-archives at the configured day boundary with a `system` `opportunity.auto_archive` audit. The worker registers `opportunity.lifecycle` hourly as a singleton on the existing Asia/Kolkata scheduler. The student closing-soon filter uses the configured threshold.

`OPPORTUNITY_LIST` and `OPPORTUNITIES_EXPORT` provide the admin/HQ CSV list with server-side campus scope and filters. The admin/HQ listing and detail show lifecycle status and the no-deadline review badge; the list has an Export CSV link. Campus admins receive their own listings plus published HQ listings targeted to their campus; HQ can export across campuses. Tests cover exact IST opening, closing-soon, deadline, archive and 60-day review boundaries, custom settings, rerun idempotence, system audit, and CSV counts/scope. The boundary tests passed, meeting Prompt 18.4's completion gate.

Validation: guarded local DB-CHECKS reset/migrated/DEMO-seeded and **108 files / 1,172 tests** passed. CHECKS passed format, lint, typecheck, **108 files / 1,172 tests**, and web/worker builds. Full E2E passed **138 with two established skips** in **9.4 minutes**; focused admin desktop and 390 px journeys also passed separately. AUTHZ passed **15/15**. See `IMPLEMENTATION_STATUS.md` for earlier 18.1–18.3 evidence.

## Resume point and boundaries

Continue with Prompt 18.5 final audit in this Phase 18 chat. Re-read the Phase 18 acceptance criteria, D-4, §13, and plan §11.6; verify Prompts 18.2–18.4 against evidence, rerun all gates, and run the lifecycle job on DEMO data. Keep automated ingestion deferred and conditional: do not add adapters, fetch jobs, queues or deduplication flows. The owner still needs to supply production program, degree and branch eligibility lists; DEMO development data does not block the audit.

Migration 0033 is additive. On application rollback, retain lifecycle/review fields and audits and use a reviewed forward migration for corrections. The `origin = 'manual'` CHECK remains until a separately approved ingestion phase. Local services use `docker compose up -d`. The disposable development database was reset, migrated, DEMO-seeded and bootstrapped with active scoring settings for E2E. Standard gates are CHECKS (`pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build`), DB-CHECKS (`pnpm db:reset:local && pnpm db:migrate && pnpm db:seed:dev`, then `pnpm test`), E2E (`pnpm e2e`) and AUTHZ (`pnpm test:authz`).
