# Phase handoff: Phase 19 PASS → Phase 20 kickoff

Date: 2026-12-03 (Asia/Kolkata). Branch `phase-15-progress`, HEAD `69cdcb7` (`phase 18`). Phases 1–19 are PASS. Phase 19 implementation and audit changes remain uncommitted; the two pre-existing Phase 18 trace-test changes are preserved. No commit, push, deployment, non-local database operation or new dependency was performed.

## Phase 19 acceptance and interfaces

P19-AC-1…6 pass. Migrations 0034–0035 add `event`, `club`, `club_membership` and `landing_card`, with the event-to-club FK and uniqueness/date/URL constraints. Speaker consent defaults to false. Core `events`, `clubs` and `landing` exports provide validated, authorized actions and projected queries. Audits use `event.*`, `club.*` and `settings.update`. The `events` CSV ListDefinition is scoped to admin/HQ ownership.

Campus admins manage only their own events/clubs; HQ manages global/any-campus events and campus clubs. `/app/events` selects own-campus plus global records, upcoming/ongoing first. `/events` and `/events/[slug]` are public, indexable and in the sitemap; SQL filters and an allowlist projector exclude member events, student/ownership internals and nonconsenting speaker names. Times include IST and browser local time. Club details, membership and lead selection are authenticated and campus-scoped. `/hq/settings/landing` manages ordered active cards on `/`, with safe internal/HTTPS links and HTTPS image URLs. DEMO seed creates Kaizen Tech, Nexcell, Khel Society and Malhar on each DEMO campus.

The audit repaired populated-club moves that retained memberships from the former campus. Such moves now return a validation error without deleting memberships; empty clubs can move. Join/leave lock the club row to serialize membership changes with updates. Regression tests also explicitly deny student event edits/deletes and check unchanged data, public HTML privacy and HQ editing an existing landing card.

## Evidence and local state

Guarded DB-CHECKS reset, migrated and DEMO-seeded the disposable local development database, including 12 clubs. The initial test run caught the new club-move regression; the repaired focused run passed 2 files / 15 tests, and the full rerun passed **115 files / 1,218 tests**. CHECKS passed formatting, lint, strict typecheck, the full suite and web/worker builds. AUTHZ passed **15/15**. Full `CI=1 pnpm e2e` passed **142 with two established gallery skips** in **10.3 minutes**, across desktop, 390 px mobile and production, with no failing or flaky tests. Both Phase 19 journeys passed on both viewports, including consent, anonymous/private denial, campus scope, club membership, saved landing-card editing, accessibility and overflow. Direct production probes confirmed public 200s, missing-event 404 and anonymous private-route 307 redirects.

The local `pnpm db:seed:prod-bootstrap` inserted settings defaults and an active scoring config for E2E; it created no users or students. Vitest integration setup migrates the test database. Full acceptance mapping, commands, initial failures and repair are in [the audit report](docs/reports/phase-19-prompt-19.4.md).

Scoped TODO/FIXME, deferred-feature and secret scans were clear; `.env` remains ignored. No deferred Interview Practice product, promo carousel, practice widget, what's-new feed, blog, automated ingestion or later-phase feature was added. Shared navigation/routes preserve the practice placeholder and reserved redirects. Recovery: retain the additive tables, rows and audits on application rollback; use reviewed forward migrations.

**OQ-28 remains open** for HQ's formal speaker-consent policy. The implemented safe default is false; public speaker names require explicit consent. No speaker-photo upload or practice consent feature was added. OQ-07 remains an owner input for separately approved opportunity ingestion.

## Phase 20 kickoff

Start Phase 20 Prompt 20.1 in a fresh chat. Read prompts.md §0, §3 and Phase 20, `IMPLEMENTATION_STATUS.md`, this handoff and its named plan/Next.js docs. Independently rerun Phase 19's gates before implementation. Phase 20 owns field privacy, the student directory and projected student profiles; keep the specified `directory.crossCampus = true` default while recording OQ-04 and OQ-12. No Phase 20 implementation was started here.

Local services: `docker compose up -d`. Standard gates: CHECKS (`pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build`); DB-CHECKS (`pnpm db:reset:local && pnpm db:migrate && pnpm db:seed:dev`, then `pnpm test`); E2E (`pnpm e2e`); AUTHZ (`pnpm test:authz`). Database resets remain restricted to the guarded local disposable-database script.
