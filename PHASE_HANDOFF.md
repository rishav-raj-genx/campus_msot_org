# Phase handoff: Phase 20 PASS → Phase 21 kickoff

Date: 2026-12-03 (Asia/Kolkata). Branch `phase-15-progress`, HEAD `520f11d` (`phase 19`). **Phases 1–20 PASS; P20-AC-1…5 met.** All 56 intended changed/untracked files remain uncommitted and nothing is staged. No commit, push, deployment, new dependency or non-local database operation was performed.

## Delivered interfaces and repairs

Migration 0036 adds/backfills unique name-derived `student_profile.profile_slug` values, search indexes and the insert trigger. Students can regenerate their slug once, with row locking and audit. `/app/students` provides the active-student directory with scope, fuzzy name/skill search, filters and 24-card pages. `/app/students/[slug]` and its intercepted modal share the authorized member loader/DAL. Private student fields, pending work and unshared resumes are excluded, including when viewing one's own member profile. Programming and OSS member leaderboard links replace the temporary drawer. Administrative detail links retain their existing scopes.

HQ privacy edits require fresh authentication, stay within registry maxima and audit `settings.update`. The audit fixed hidden metadata/filter matches, per-student search leakage, raw identifier fallbacks and unprojected leaderboard fields. Hidden programming metrics are excluded before ranking/filtering. Mobile table containment and viewport-based modal geometry keep Close visible. Header/body scrolling, focus restoration and back/forward history are covered. The null catch-all modal slot is registered in the route manifest and authorization matrix. Browser fixtures restore settings and delete their readiness-score rows before student cleanup.

## Final gates and environment

Guarded DB-CHECKS reset, migrated through 0036 and DEMO-seeded the disposable local database. The settings bootstrap supplied defaults and an active scoring config without creating users/students. CHECKS passed formatting, lint, strict typecheck, **118 files / 1,229 tests**, and web/worker builds. AUTHZ passed **17/17**. Full E2E passed **146 with two established gallery skips in 11.7 minutes**, across desktop, 390 px mobile and production, with no failing or flaky tests. Both viewports passed every new Phase 20 trace: directory search, profile/leaderboard modals, GitHub navigation, history/focus, HQ narrowing, widening denial and resume sharing.

Concurrent local testing required an isolated checkout with independent local Postgres/Mailpit services. All 53 changed source files matched the primary checkout by SHA-256 after the final run. The temporary app/worker and Compose services were stopped and the checkout removed. Logs remain at `/tmp/p20-final-{db,gates,authz,e2e}.log`; desktop/mobile screenshots are at `/tmp/p20-audit-evidence/`. These temporary artifacts are supplemental; durable evidence is in the audit report.

The primary development database was separately guarded-reset, migrated, DEMO-seeded and bootstrapped for a clean handoff. No non-local database was touched. Final secret, TODO/debug, dependency, deferred/later-phase and whitespace scans were clear; `.env` remains ignored. Phase 21–25 and deferred practice/ingestion implementations remain untouched.

## Owner decisions and recovery

**OQ-04 and OQ-12 remain open for HQ sign-off; retain `directory.crossCampus = true`.** Turning it off restricts profile/directory access to the viewer's campus. Rankings retain their cohort default. Self visibility is separate from the privacy ceiling: `super_admin` hides skills from ordinary members/admins while the owner and HQ retain their permitted access.

Next's streamed not-found UI may retain HTTP 200. Negative browser tests require not-found UI, noindex and no peer data; the DAL denies with `NotFoundError`. Peer OSS detail retains its existing authorization: members see projected summaries, tracker navigation and safe external GitHub links; own detail links remain available.

On application rollback retain the additive slug columns, constraints, trigger, functions, indexes and audit history; use a reviewed forward migration. Regenerating a slug intentionally invalidates its old URL.

## Next chat

Start **Phase 21 Prompt 21.1** in a new chat. Read `prompts.md` §0, Phase 21, this handoff and `IMPLEMENTATION_STATUS.md`; compare the uncommitted scope and independently reverify the Phase 20 prerequisite gates before Phase 21 implementation. No Phase 21 work has started. There are no known Phase 20 defects or blockers.

Full acceptance, changed-file and repair evidence: [Prompt 20.5 report](docs/reports/phase-20-prompt-20.5.md).
