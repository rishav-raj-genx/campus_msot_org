# Phase handoff: Prompt 15.2 complete → Prompt 15.3

Date: 2026-11-30 (Asia/Kolkata). Branch `main`, base HEAD `76845c4`. Phase 14.2–14.5 and Prompt 15.2 changes remain uncommitted. No commit, push, deployment, non-local database operation or new dependency.

## Current gate: Prompt 15.3 READY

Prompt 15.1 reverified Phase 14. Prompt 15.2 passes its atomic-save, per-cell-audit and HQ-only-denial gate. CHECKS/DB validation: **94 files / 1,075 tests**; AUTHZ: **14/14**; full E2E: **118 passed / two established mobile gallery skips**, 7.6 minutes. Phase 15 remains NOT PASS pending 15.3–15.6. See [15.2 report](docs/reports/phase-15-prompt-15.2.md).

### Academic grid contracts

`@campus-msot/core/academics` exports `getAcademicOptions(scope, db?)`, `getAcademicGrid(scope, context, db?)`, `getAcademicHistory(scope, studentId, db?)`, `saveAcademicGridAction(input, deps?)` and `academicHistoryAction({studentId}, deps?)`. The DAL requires the Super Admin audience. The action uses `can(academics:mutate)`, `requireFreshAuth(viewer.session, 15)` and the branded write scope. Server bridges bind request headers. Campus admins, students and anonymous callers are denied.

The shared browser-safe `@campus-msot/core/academics/input` defines `AcademicContext`: campusId, batchId, sessionId, view (summary/semester/internal), semesterNo, kind (MST/UT), sequence and optional subject represented as an empty string. Save input rows contain studentId plus complete `before` and `values` maps for the selected view. Blank nullable summary values clear the field; other cells are required. Values are canonicalized for optimistic comparison. Student locks precede reads/writes; stale values or changed campus/batch membership abort the entire transaction. Semester identity spans sessions, so select the stored session when editing an existing semester.

Each changed cell creates an `academic.<view>.<field>` audit with entity type `academic_cell`, student ID as entity ID, `before/after: {value}`, and metadata containing student, field, editor, timestamp, source and context. A separate grid audit records only the changed-cell count. The existing student activity feed filters to entity type `student` and excludes these records. `AcademicSaveResult.change` is a typed `AcademicChangeEvent` containing changed student IDs and source grid, for Phase 16; it does not schedule recomputation.

Migration 0023 adds the three academic tables and updated-at triggers. Internal uniqueness is NULLS NOT DISTINCT, so an absent subject cannot create duplicate entries. Keep these tables/history on application rollback and use a forward repair. DB validation used guarded `--test` reset/migrate/seed, then reset/migrate before the fixture-based tests. Development received migration 0023 without a reset.

### Import pipeline API for Prompt 15.3

`@campus-msot/core/imports` exports `ImportContract<TParsed,TRefs,TExisting,TPayload>`: kind, headerSchema, rowSchema, assertColumnsAllowed, resolveRefs, matchExisting, diff and apply. `runDryRunImport(scope, contract, input, db?)` parses UTF-8 CSV in memory, validates uploader headers and rows, and persists the hash, parsed cells, diffs and job metadata without writing domain records. `confirmImportJob(scope, contract, input, db)` locks the job, enforces the 24-hour window, revalidates saved cells against current state, rejects a changed preview and applies through a savepoint. Use the surrounding action transaction for per-cell import audits.

Current pipeline context includes campus, actor, scope, executor and time; academic batch/session/view metadata must be persisted and restored securely when adding the three import contracts. The existing student contract still rejects academic columns for every actor until 15.3 changes the header policy and domain apply path. No academic import route or contract has been implemented yet.

OQ-21 remains default-on campus assessment entry; OQ-11 remains read-only self academics. Neither blocks. Do not add assessment-score tables before 15.4 or readiness computation before Phase 16.

## Retained Phase 14 baseline

**Phase 14 PASS.** CHECKS and guarded DB-CHECKS pass with 92 files / 1,069 tests; standalone AUTHZ is 14/14; full E2E is 116 passed / two established mobile gallery skips. OQ-06 remains manual only. No automated LeetCode/CodeChef adapter or unverified CodeChef star-band configuration exists. See the [14.2](docs/reports/phase-14-prompt-14.2.md), [14.3](docs/reports/phase-14-prompt-14.3.md), [14.4](docs/reports/phase-14-prompt-14.4.md) and [14.5](docs/reports/phase-14-prompt-14.5.md) reports.

## Student programming leaderboard contracts

`@campus-msot/core/dal` exports `leaderboard(scope, platform, listQuery)`, `programmingQuery`, `PROGRAMMING_LIST`, `PROGRAMMING_PLATFORMS` and the programming query/result types. One PostgreSQL statement returns ranked page rows, the pinned own row, scope metadata and section options. Defaults are LeetCode problem points, Codeforces current rating and CodeChef current rating. Secondary metrics follow plan.md §11.4; stable student ID affects display ordering only, so exact metric ties share a competition rank and produce the expected rank gap. NULL primary metrics are unranked, not linked is labelled and ordered last, and only active students with active enrolments participate.

The member loader calls `scopeFor(..., { studentContext: true })`. This preserves the member cohort scope even when the student also holds a campus-admin/President grant. `leaderboard.studentScope` may widen the branded scope to campus/all; raw `campusId` and `batchId` list parameters are not accepted. The student scope defaults to the active batch.

Admin/HQ use `administrativeLeaderboard(scope, platform, query)` and `rankingsQuery`; CSV uses `listRankingRows` without pagination. `RANKINGS_LIST` adds `campusId` and `batchId` filters. Admin campus IDs are server-forced and cross-campus requests fail before query execution. HQ can choose campus and batch. Registered exports are `rankings.leetcode`, `rankings.codeforces` and `rankings.codechef`, all on the `leaderboards` module with the campus-admin-student column floor.

Routes are `/app/programming` (server redirect) and `/app/programming/[platform]`. The page has independent platform tabs/sorts, scope and own-rank badges, shared and platform filters, explicit `DataStateBadge` labels, `Not available` for NULL, 50 rows per page and an own-row pin. Row activation opens the temporary Radix stats drawer and canonical public profile; Phase 20 must replace it with the full profile modal. SQL timestamps from the raw executor are validated and normalized to `Date` at the DAL boundary.

Admin/HQ routes are `/admin/rankings/[platform]` and `/hq/rankings/[platform]`. Both use the same 50-row view, filters, data-state rules and temporary row drawer. `getStudentCodingDetail(scope, studentId)` supplies five platform cards for the student-detail Coding tab; cross-campus IDs return 404 and NULL metrics stay unavailable. The cards expose source (`api`/`manual`), verifier, `as_of`, public profile and data state.

## Weekly coding metric history

`@campus-msot/core/coding-metrics` exports `codingMetricsWeekStart`, `captureWeeklyCodingMetrics` and `codingMetricsWeeklyJob`. Queue `snapshot.coding_metrics.weekly` runs Monday 02:00 Asia/Kolkata. The captured timestamp is Monday 00:00 IST, and migration 0022 uniquely keys `(student_id, platform, captured_at)`, so job retries are idempotent. Each snapshot copies all nullable metric fields, availability, source, verifier and metric `as_of` from `coding_metrics_current`.

## Manual-stat contracts for Phase 14

`@campus-msot/core/manual-stats` exports strict discriminated schemas, `getOwnManualStats`, `submitManualStatsAction`, `reviewManualStatsAction`, `runManualStatsMaintenance` and `manualStatsMaintenanceJob`. Supported manual platforms are `leetcode`, `codechef` and `gfg`. The submit action derives `evidence_url` from the active `external_account`; it never accepts a student-supplied evidence URL. A unique partial index permits one pending row per student/platform.

Submitting updates `platform_sync_state` to `manual_pending` but does not write `coding_metrics_current`. Verification parses the stored JSON again, upserts current metrics with `source=manual`, `verified_by`, `as_of`, and changes sync state to `manual_verified`. Rejection requires a student-visible reason and sends a notification. Manual-only streak, calendar and global rank are NULL and `not_available`. The integration gate explicitly verifies that a second pending LeetCode payload does not replace the prior verified metric row.

The `platform_stats` queue adapter is registered with the shared registry. It scopes list/detail reads through the student's campus, renders all submitted values, and gives the canonical profile URL to the shared `SafeExternalLink`. Campus Admin review outside its campus is 404. The shared registry now has seven kinds (six work kinds plus platform stats).

Worker queue `sync.manual_stats.maintenance` runs daily at 09:15 Asia/Kolkata. It reads `sync.stalenessThresholds.manualDays` (default 45), marks expired `manual_verified` rows stale, and emits the “last verified N days ago” reminder at most once per 30-day age bucket. Notification and email job creation run in one transaction. There is no `codechef.starBands` setting because published divisions were not verified in this prompt; stars remain explicitly self-reported.

## Coding metric inputs consumed by Phase 16

Phase 16 must read current platform inputs from `coding_metrics_current` joined to the active `external_account` and its `platform_sync_state`. Include a row only when its state is API `ok`/`stale` or `manual_verified`; `manual_pending`, `pending_first_sync`, failures, private/not-found and unlinked platforms contribute no verified input. A pending manual submission never changes the current row, so do not read `manual_stat_submission` as a scoring source.

The exact scoring fields from plan.md §13.3 are:

- LeetCode verified problem input: `solved_easy`, `solved_medium`, `solved_hard`; Phase 16 derives `1·E + 2·M + 3·H` or may consume the equivalent persisted `problem_points`. All three components must be available; never coerce a NULL component to zero.
- GFG verified problem input: `solved_total`, weighted by Phase 16 as `0.5·solved`.
- Rating candidates: `rating` from each eligible platform row. The v1 formula takes the maximum normalized candidate using the platform bands in the active scoring config. NULL ratings are absent candidates, not zero.
- Provenance/state fields required for the verified-only rule and explanation: `platform`, `source`, `verified_by`, `as_of`, `field_availability`, plus the joined sync status and timestamps. Manual `as_of` is the verification time. `stale` remains eligible under Prompt 16.4 but must stay visibly stale in projections.

`coding_metrics_current` also contains leaderboard-only or explanatory fields (`max_rating`, rank titles, stars, solved totals/breakdowns, contests, global rank and streak). They are not additional v1 readiness formula inputs unless plan.md/config explicitly says so. `coding_metrics_history` is the weekly trend source and is not a substitute for the current scoring row. Manual unavailable fields remain SQL NULL with `field_availability=not_available`.

## Work domain and verified queries for Phase 16

`@campus-msot/core/work` exports:

- `createWorkDraftAction(content, deps?)`, `submitWorkAction({id,version}, deps?)`, `withdrawWorkAction`, `deleteWorkAction`.
- `editWorkAction({id,version,content}, deps?)`: draft remains draft; pending/rejected becomes pending. A resubmitted correction retains `supersedesId`.
- `requestWorkCorrectionAction({id,version,content?}, deps?)`: a new `correction_pending` version, linked to the verified original.
- `reviewWorkAction({id,version,decision,...controls}, deps?)`: `verified` or `rejected`; rejection requires a student-visible reason. Approval validates kind controls. Every mutation uses `action()` and `work.*` audits.
- `submitNewWork(content, deps?)`: audited create and submit in one transaction.
- `listOwnWork(scope, db?)`: self/profile scope only, projected current items.
- `getWorkItem(scope, id, db?, overrides?)`: scoped/projected item, kind-specific details and authorized review history. Own views always use the self projection, including student admins. Peer non-verified, deleted and archived IDs return 404. Member views contain no review rows.
- `transitionWork(state,event)`: pure transition and terminal-state guard.

For Phase 16, `listVerification(scope, {student: studentId, status: "verified", kind?}, db?)` (or `listWorkForReview(scope, sameFilters, db)`) is the existing administrator-scoped verified-item query. It applies campus, student, status, `deleted_at IS NULL` and `archived_at IS NULL` in SQL. Fetch subtype fields/current review controls with `getWorkItem`. Match the verified decision to the current item version when selecting rating/confirmed flags. Do not score drafts, pending/rejected corrections, archived originals or student-claimed real users without reviewer confirmation. Do not use `status: "all"` for scoring. No scoring recompute, impact preview or scoring formula was introduced here; Phase 16 must add its own job and policy wiring.

Student locks precede work-row locks. Limits count one current verified item and its correction as one logical slot. They are 20 projects, 50 achievements and 50 certificates. Approval archives the original atomically; rejection leaves it current. Rejected corrections must be edited/resubmitted or deleted before requesting a new correction. Preserve these rules and migration triggers.

## QueueItemKind extension API for Phase 14

Import `@campus-msot/core/verification`. `registerQueueItemKind(adapter)` accepts:

```ts
interface QueueItemKind {
  key: string;
  label: string;
  list(scope: Scope, filters: VerificationFilters, db: Executor): Promise<readonly QueueRow[]>;
  detail(scope: Scope, id: string, db: Executor): Promise<QueueDetail>;
  render(detail: QueueDetail): readonly QueueField[];
  reviewControls(detail: QueueDetail): readonly QueueControl[];
  decisionHandler(input: unknown, deps?: ActionRuntimeDeps): Promise<unknown>;
}
```

Six work adapters and the platform-stats adapter register on module import. `key` is an extensible string. Registration replaces the same key for Next hot reload; unknown kinds/IDs return 404. `QueueRow` supplies id/kind/title/status/version/studentId/studentName/campusId/campusName/submittedAt. `QueueDetail` contains the projected detail fields, review history and other submissions. `render` returns serializable `{label,text,href?}` fields; the shared server view renders HTTPS proof URLs through `SafeExternalLink`. Controls declare name/label/type (`checkbox`, `rating`, `select`), options and optional initial value. The shared form decodes only those registered controls and standard decision fields, rejects files/duplicates/unknown keys and invokes the adapter handler. Each new handler must use `action()`, its own strict schema, scoped policy, ownership guard and audit; registration grants no permission.

`listVerification` merges registered adapter results, orders oldest first and supplies the shared queue/CSV. `getVerificationDetail` validates scope and UUID before dispatch. `VERIFICATION_LIST` defines kind/campusId/batch/section/student/status/olderThan filters and submittedAt sorting. The platform-stats adapter maps pending/verified/rejected directly to this contract and owns its action, tests and AUTHZ rows.

`verification` is registered in the existing CSV framework. CSV uses the same filters, scopes, formula escaping, row limit and audit infrastructure; private notes are not export columns.

## Notifications and browser boundaries

Review, review status/correction archival, in-app notification and `email.notification` job are one transaction. Queue data contains only the notification ID. `event_key` uniquely identifies the review event. The worker locks the notification and checks `email_sent_at` before SMTP; failed delivery remains retryable. Normal duplicate job execution is suppressed, but SMTP acceptance followed by a process crash before commit retains the standard at-least-once delivery window. Inactive/deleted recipients are skipped. Failed jobs can be retried from existing HQ job controls.

`getOwnNotifications`, `getUnreadNotificationCount` and `markNotificationReadAction` accept only the owner's profile scope; the action is audited. Payloads contain title, student-visible reason and relative work URL, never private notes. The MemberShell bell and notifications page expose only this projection.

The queue panel is selected by `item`/`itemKind` on `/admin/verification` or `/hq/verification`. HQ's existing cookie selector supplies the default campus and clears stale queue parameters on changes. Explicit query campus filters remain scoped. Review controls are hidden for owners and non-reviewable states, with server/trigger enforcement independent of the UI. The rubric comes from `review.mentorRubric`; its default is labelled “Draft rubric, pending HQ approval”. OQ-13 is pending and explicitly non-blocking.

My Work `[id]/layout.tsx` resolves ownership before its loading boundary. Admin/HQ root loading boundaries were moved into existing feature segments, excluding verification, to allow queue checks to return actual HTTP 404 before streaming. Preserve that ordering. Shared student-tab constants live in `lib/student-detail-tabs.ts`, outside the client component. No upload form or handler exists. Empty optional review fields become undefined; form errors retain submitted values. Reject validation must be awaited before a browser test fills and submits again.

## Schema, recovery and environment

Migration 0019 adds all eight work tables, required fields/indexes, reviewer-owner/current-version checks, subtype guards and campus propagation. Migration 0020 adds notifications and recipient indexes. Owner migration also creates the worker queue; runtime remains DML-only. `pnpm db:generate` reports no schema drift. Keep additive tables/history on app rollback; never drop populated tables or rewrite applied migrations. Use a reviewed forward repair.

Prompt 14.5 ran the exact §0 DB-CHECKS command, which reset `campus_msot_dev`, migrated through 0022 and reseeded 300 DEMO students. The earlier live GitHub OAuth database row is therefore no longer present; Phase 12's linked durable report is historical evidence only. Credentials remain in ignored `.env`. Future work should use the explicit `--test` reset/migrate/seed variants when a disposable database is intended and must not claim that the owner verification still exists locally without repeating it.

## Next prompt

Continue with Prompt 15.3 (academic bulk import) in this Phase 15 chat. Prompt 15.2 is complete; do not repeat the kickoff or implement 15.4/15.5 early. Phase 15 must not add readiness computation beyond its typed hooks. OQ-06 remains manual only. OQ-13 remains pending and non-blocking for the later readiness phase.
