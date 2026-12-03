# Phase handoff: Phase 21 PASS; Phase 22 kickoff READY

Date: 2026-12-03 (Asia/Kolkata). Branch `phase-15-progress`, HEAD `6816eb6` (`phase 20`). **Phase 21 Prompt 21.4 final audit PASS; P21-AC-1…5 met.** Phase 22 has not started. All work remains unstaged/uncommitted; no commit, push, deployment or non-local database operation.

## Repository state and next action

**72 intended Phase 21 paths**, including **64 TS/TSX files**, remain changed/untracked. The final audit changed 12 paths; 60 inherited paths are byte-for-byte unchanged. Complete inventory: `/tmp/p21-4-changed-paths.json`. Tested source hashes: `/tmp/p21-4-source-hashes.json` (64 TS/TSX files plus migration SQL); pre-audit baseline: `/tmp/p21-4-baseline.json`. No dependency or Next/Playwright configuration changes.

Start **Phase 22 Prompt 22.1 in a fresh chat** using prompts.md. Compare the current branch/head/worktree with this handoff, re-read its required plan sections and independently rerun all Phase 21 gates before implementing Phase 22. Do not infer PASS from this document alone. Comparison/report implementation belongs to Phase 22; PDF remains Phase 23. No deferred module work is authorized.

## Delivered interfaces and decisions

- `/admin` uses nine campus-scoped SQL aggregates with live StatTiles, Recharts/text equivalents and filtered drill-downs. HQ selects one campus and opens the shared read-only `/hq/campus-overview`; HQ scope stays `all`. Top-five and preview lists are bounded in SQL. Pending PR disqualifications are explicitly Not available because the existing model applies disqualifications immediately.
- `dal/overview-predicates.ts` shares follow-up branches between count, roster, preview, full list and CSV. `/admin/followup` and registered `followup` CSV return one row per active/invited student, reason codes, assessment/platform details and next steps. Staff academic reasons obey HQ/student privacy; President/VP never receive them. Attendance is flagged **strictly below 75%**, excluding exactly 75%.
- `/admin/team` lists active campus-admin grants, titles/names and real persistent login/activity timestamps, read-only. Unknown values display Not recorded. Migration **0037_quiet_next_avengers** adds nullable `user.last_login_at` and `last_activity_at`, backfilled from retained sessions. Authenticated viewer activity writes occur after session/MFA checks, monotonically, with a one-minute activity-write threshold; logout does not erase history.
- `/admin/activity` projects registered, permitted non-sensitive fields before HTML/CSV serialization. Academic diffs, sensitive/unknown nested payloads and metadata are excluded for all campus-admin titles. `/hq/audit` includes all campuses, academic diffs and scrubbed context with actor/action/entity/IST-date/campus filters, including archived campuses. Registered `audit` CSV uses identical scope/filter/projection. Runtime audit storage remains insert-only.
- The final audit repaired the activity tile's window mismatch: both overview activity tiles pass validated `recentDays=30`; page, pagination and CSV share it. Filter submissions retain the shortcut; explicit IST dates replace it. Foreign-campus overrides on `/admin` now also record `authz.denied` through the existing operational scope helper.
- `list/operations.ts` defines the URL contracts; `exports/operations.ts` registers exports. The pure `exports/limits.ts` keeps CSV serialization out of the worker graph. Existing scoring formulas, role rights and privacy defaults are unchanged. OQ-04/OQ-12 defaults remain in force; no Phase 21 owner input remains outstanding.

## Final verification evidence

All final gates exited **0** against frozen implementation source:

| Gate      | Actual result                                                                                                                        |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| DB-CHECKS | Guarded disposable local reset, migrations through 0037, DEMO seed and settings/scoring bootstrap; full tests below passed afterward |
| CHECKS    | Format/lint/strict typecheck, **124 files / 1,258 tests** (187.97 seconds), web/worker builds                                        |
| AUTHZ     | **19/19** (24.41 seconds), including actual scoped reads/CSV, tiering/redaction and audited campus tampering                         |
| E2E       | **150 passed / two established mobile gallery skips in 10.7 minutes**, desktop/390 px mobile/production; zero failures/flaky tests   |

Focused repair tests passed **26/26**; both overview/operational browser journeys on both viewports passed **4/4 in 1.4 minutes**; audit-window presentation assertions passed **3/3**. The combined trace starts at `/admin`, follows the backlog to verify a real synthetic item, asserts persisted status/reviewer/private note and reduced backlog, then follow-up CSV, team and activity. It checks another campus's exclusion, President academic-reason denial, campus-admin denial at `/hq/audit`, HQ filters/export, axe and no overflow. The test checks the queued readiness job because recomputation intentionally waits 60 seconds; scheduling is unchanged. Synthetic child rows/jobs are cleaned up.

Both audit defects were reproduced before repair and all required gates rerun. Final source/scope/whitespace/debug/secret checks pass; eight configured secret values were checked without printing them. No fabricated KPI numbers or colour-only chart information. No comparison, PDF, deferred work or unrelated changes.

Logs: `/tmp/p21-4-final-{db,checks,authz,e2e}.log`; focused/regression logs `/tmp/p21-4-{focused,focused-e2e,window-ui,home-red,activity-red}.log`. Screenshots: `/tmp/p21-overview-{desktop-chromium,mobile-390}.png`, `/tmp/p21-3-{followup,activity,hq-audit}-{desktop-chromium,mobile-390}.png`. Full evidence: [21.4 report](docs/reports/phase-21-prompt-21.4.md); historical [21.2](docs/reports/phase-21-prompt-21.2.md) and [21.3](docs/reports/phase-21-prompt-21.3.md) reports retain earlier failures/repairs and gates.

## Recovery and local verification commands

Retain migration 0037's additive timestamp columns and all audit/domain history on application rollback; use reviewed forward migrations for corrections. Only reset disposable local databases with the guarded script. DEMO seed needs the settings/scoring bootstrap; it creates no users.

```sh
docker compose up -d
pnpm db:reset:local && pnpm db:migrate && pnpm db:seed:dev && pnpm db:seed:prod-bootstrap
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm test:authz
pnpm e2e
```

**Resume point: Phase 22 Prompt 22.1 kickoff in a fresh chat. No implementation work remains in Phase 21.**
