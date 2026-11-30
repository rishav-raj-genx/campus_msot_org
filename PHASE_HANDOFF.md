# Phase handoff: Phase 13 PASS

Date: 2026-11-29 (Asia/Kolkata). Branch `main`, base HEAD `3b89bf0`. All Phase 13 changes remain uncommitted. No commit, push, deployment, non-local database operation or new dependency.

**Phase 13 passed.** Guarded DB-CHECKS and schema drift check pass; CHECKS pass with 88 files / 1,058 tests; standalone AUTHZ is 14/14; final E2E is 110 passed with two established mobile gallery skips (7.2 minutes). Desktop and 390 px work-queue traces pass. An initial interrupted run exposed bell accessible-name and fallback-IP authentication-fixture isolation defects; both were repaired and the complete suite was rerun. See [13.4 report](docs/reports/phase-13-prompt-13.4.md) and [13.5 audit](docs/reports/phase-13-prompt-13.5.md).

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

Six work adapters register on module import. `key` is an extensible string. Registration replaces the same key for Next hot reload; unknown kinds/IDs return 404. `QueueRow` supplies id/kind/title/status/version/studentId/studentName/campusId/campusName/submittedAt. `QueueDetail` contains the projected detail fields, review history and other submissions. `render` returns serializable `{label,text,href?}` fields; the shared server view renders HTTPS proof URLs through `SafeExternalLink`. Controls declare name/label/type (`checkbox`, `rating`, `select`), options and optional initial value. The shared form decodes only those registered controls and standard decision fields, rejects files/duplicates/unknown keys and invokes the adapter handler. Each new handler must use `action()`, its own strict schema, scoped policy, ownership guard and audit; registration grants no permission.

`listVerification` merges registered adapter results, orders oldest first and supplies the shared queue/CSV. `getVerificationDetail` validates scope and UUID before dispatch. `VERIFICATION_LIST` defines kind/campusId/batch/section/student/status/olderThan filters and submittedAt sorting. Map a future platform-stats adapter's internal states onto this queue contract; no manual-stat table, action or adapter exists yet. Add its tests and AUTHZ rows in Phase 14.

`verification` is registered in the existing CSV framework. CSV uses the same filters, scopes, formula escaping, row limit and audit infrastructure; private notes are not export columns.

## Notifications and browser boundaries

Review, review status/correction archival, in-app notification and `email.notification` job are one transaction. Queue data contains only the notification ID. `event_key` uniquely identifies the review event. The worker locks the notification and checks `email_sent_at` before SMTP; failed delivery remains retryable. Normal duplicate job execution is suppressed, but SMTP acceptance followed by a process crash before commit retains the standard at-least-once delivery window. Inactive/deleted recipients are skipped. Failed jobs can be retried from existing HQ job controls.

`getOwnNotifications`, `getUnreadNotificationCount` and `markNotificationReadAction` accept only the owner's profile scope; the action is audited. Payloads contain title, student-visible reason and relative work URL, never private notes. The MemberShell bell and notifications page expose only this projection.

The queue panel is selected by `item`/`itemKind` on `/admin/verification` or `/hq/verification`. HQ's existing cookie selector supplies the default campus and clears stale queue parameters on changes. Explicit query campus filters remain scoped. Review controls are hidden for owners and non-reviewable states, with server/trigger enforcement independent of the UI. The rubric comes from `review.mentorRubric`; its default is labelled “Draft rubric, pending HQ approval”. OQ-13 is pending and explicitly non-blocking.

My Work `[id]/layout.tsx` resolves ownership before its loading boundary. Admin/HQ root loading boundaries were moved into existing feature segments, excluding verification, to allow queue checks to return actual HTTP 404 before streaming. Preserve that ordering. Shared student-tab constants live in `lib/student-detail-tabs.ts`, outside the client component. No upload form or handler exists. Empty optional review fields become undefined; form errors retain submitted values. Reject validation must be awaited before a browser test fills and submits again.

## Schema, recovery and environment

Migration 0019 adds all eight work tables, required fields/indexes, reviewer-owner/current-version checks, subtype guards and campus propagation. Migration 0020 adds notifications and recipient indexes. Owner migration also creates the worker queue; runtime remains DML-only. `pnpm db:generate` reports no schema drift. Keep additive tables/history on app rollback; never drop populated tables or rewrite applied migrations. Use a reviewed forward repair.

DB-CHECKS use `pnpm db:reset:local --test`, `pnpm db:migrate --test`, `pnpm db:seed:dev --test`, then another guarded test reset/migrate before fixture suites. Never reset the dev DB: it retains the real GitHub OAuth verification and approved accounts. Credentials remain in ignored `.env`. Phase 12 live evidence is linked from its report; historical provider results are not new observations.

## Next phase

Start Phase 14 only in a new chat with its Phase Kickoff prompt. Re-run the Phase 13 prerequisite gate before extending `QueueItemKind`; then add only the manual-platform-stats adapter, its table/actions and its AUTHZ/E2E coverage. Reuse the registry and verified-item helpers above. OQ-13 remains pending: the mentor rubric default is explicitly labelled draft and does not block Phase 14.
