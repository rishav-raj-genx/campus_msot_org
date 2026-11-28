# Phase handoff: Phase 12 PASS → Phase 13 READY

Date: 2026-11-28 (Asia/Kolkata). Branch `main`, HEAD `105193241394ead65762539d32765a3af47e5fc1`. All inherited Phases 9–11 work and new Phase 12 work remain unstaged/uncommitted. No commit, push, deployment or non-local DB operation was performed. No approval or local owner input is outstanding.

**All P12-AC-1…6 and AC-OSS-01…03 pass.** Start Phase 13 in a fresh chat using its kickoff prompt. Read `prompts.md` §0, the Phase 13 section, status and this handoff before editing. [Full Phase 12 report and credential setup](docs/reports/phase-12-prompt-12.6.md).

## Acceptance and live evidence

- DB-CHECKS: guarded reset/migrate/DEMO seed, exit 0; migrations 0016–0018; 39 public tables.
- CHECKS: format/lint/strict types, **82 files / 966 tests**, web and worker builds, exit 0.
- AUTHZ: **13/13**, including an additional run with all GitHub credentials blank; mock transport configuration makes CI independent of live secrets.
- Broad E2E: **108 passed / two existing gallery skips**, 6.3 minutes. The skips avoid duplicate mobile width/desktop keyboard runs. Both live Codeforces traces and desktop/mobile OSS traces pass. No Phase 12 test is skipped.
- Final DB inspection: zero stored GitHub access/refresh/ID tokens; zero private repository rows; one active OSS policy. File/fixture/log secret scans, changed JSON parsing, `.env` ignore and whitespace checks pass.
- Final compiled worker: real incremental sync and GitHub canary completed, heartbeat observed, then clean SIGTERM shutdown. Audit-owned web/worker processes were stopped; Docker Postgres/Mailpit remain available.

Owner-approved accounts: `rishav-raj-genx`, `Divyanshgupta2580`. Owner completed real no-scope browser OAuth for `rishav-raj-genx`, ID `258543216`, at `2026-11-28T03:01:24.898Z`. The sync token was never used as proof of ownership.

[Real full/incremental worker evidence](docs/reports/phase-12-live-sync.json): 53 and 24 distinct PRs respectively; rolling contributions 874 and 681; restricted counts 0 and 192. Both incremental runs preserve distinct PR totals. The verified account has 51 qualifying PRs / 24 merged external verified; the second remains unverified and has zero qualifying PRs. [Real browser evidence](docs/reports/phase-12-live-browser.json): at 390 px, counts 51 total / 14 open / 24 merged / 13 closed-not-merged, 20 repositories / 4 organisations, correct cohort/default metric/pin/detail. [Final compiled worker/canary](docs/reports/phase-12-live-final-worker.json): 16 updated PRs, incremental true, healthy canary. Fixtures in `packages/integrations/src/github/fixtures/live.json` are real public responses with no auth data.

## Architecture and interfaces

- `core/github`: custom no-scope ownership flow over the existing Better Auth session; single-use hashed session/student-bound state, ten-minute PKCE validity, server-side identity exchange, conflict/mismatch/unlink and audited writes. Callback `/api/v1/integrations/github/callback`; controls in onboarding and Edit Profile. No inherited scopes are accepted; no provider account/token is persisted.
- `integrations/github`: server token or App-installation JWT auth; current GraphQL `ISSUE_ADVANCED` / `fullDatabaseId`, public PR search, 100-item pages, >1,000 recursive disjoint date splits, one-day incremental overlap, REST search + PR/repository hydration fallback, rolling contributions. Decimal numeric IDs avoid unsafe integer coercion. Rename resolution uses the immutable verified numeric ID. Errors are bounded; tokens are transient.
- Migrations 0016–0018 add GitHub/OSS/OAuth-state tables, active verified-ID uniqueness, one active policy, count constraints, descending indexes, update triggers and exact default policy. Apply owner-only migrations before workers; runtime stays DML-only. Retain the additive tables and PR/policy data on application rollback, then use reviewed forward repairs.
- `core/sync/github`: singleton `sync.github.student`, quarter-hour due sweeps with a default 24-hour account cadence, `canary.github` daily 06:45 IST, and `oss.reclassify`. Triggers cover handle changes, verification and audited manual resync. Transactional upserts preserve overrides and last good data; student → account/PR locks serialize metric writes and scope is rechecked under lock for disqualification.
- The 2.2-second token bucket/shared PostgreSQL request clock conservatively serializes all GitHub sync requests, including identity and contribution calls. Retry-After reserves the provider clock; retries cannot bypass it. This may be slower than the plan's search-only throughput estimate; no 1,000-student throughput guarantee is claimed. A real incremental query measured GraphQL cost 1.
- `core/oss`: versioned rules/classifier/current metrics, branded scoped readers, HQ activation and campus/HQ disqualification. Students see cohort summaries and their own full PR detail. Admins are campus scoped; HQ spans campuses. Unlink clears verification and eligibility while retaining the required profile link. Reclassification jobs are keyed per policy version so activation during a sweep is not lost.
- UI: member/admin/HQ tracker and detail, summary with four separate counts, filters/pinned competition ranking, grouped counts, chart and table alternative, mobile override cards, HQ policy settings, student detail Open Source tab and navigation. `oss.leaderboard` and `oss.prs` reuse the Phase 8 CSV pipeline, scopes and formula escaping; ordinary students cannot export.
- Shared Button now has a client renderer and separate style helper; existing imports are compatible. Recharts 3.11.1 (MIT) and its matching `react-is` 19.3.1 peer (MIT) are pinned. No telemetry, install-script permission or release-age exception was added.

## Phase 16 metrics (no readiness scoring implemented)

- **`oss_metrics_current.merged_external_verified`**: deduplicated merged qualifying external public PRs authored by the active verified numeric GitHub identity, excluding admin overrides and active-policy exclusions. Unlink/reclassification updates this input transactionally. Current observed value for the verified live account: 24.
- **`github_activity_current.contributions_365d`**: the actual `contributionCalendar.totalContributions` from GitHub for the rolling 365-day range. `restricted_contributions_365d` is a separate reported contribution count, never PR metadata or a PR count.
- Join the active GitHub `external_account`, `platform_sync_state` and current-row `as_of`. A missing row means unavailable, not zero. Failed refreshes retain last good values; changed handles clear derived current rows. Phase 16 must apply its specified freshness/ownership/formula rules and normalization; none was added here.
- No directory routes, Interview Practice, unofficial coding adapters or later-phase scoring features were added.

## Environment and local repeat commands

Local credentials are present only in ignored root `.env`: `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`, `GITHUB_SYNC_TOKEN`. The three App variables are optional under the selected token path. Keep values out of chat, reports, fixtures and logs. Detailed local/staging/production registration, callback URLs, rotation and the untested alternate App-installation credential path are documented in the audit report. No staging/production access was attempted.

The owner acceptance student is explicitly labelled DEMO. Local sign-in values are only in `.env` as `DEMO_GITHUB_LIVE_EMAIL` and `DEMO_GITHUB_LIVE_PASSWORD`; no activation email is needed for that test login. `prepare-github-live.ts` refuses non-local/non-disposable DBs. A later required guarded DB reset removes this DEMO identity/data; the durable report retains the historical acceptance evidence. Repeat owner OAuth only if fresh live verification is required.

From the repository root:

```sh
pnpm db:migrate
pnpm -F worker build
node --env-file=.env apps/worker/dist/index.js
```

With a running worker, repeat public evidence:

```sh
pnpm -F @campus-msot/core exec tsx --env-file="$PWD/.env" "$PWD/packages/integrations/scripts/record-github.ts"
pnpm -F @campus-msot/core exec tsx --env-file="$PWD/.env" "$PWD/packages/core/scripts/audit-github-live.ts"
```

The browser helper `packages/core/scripts/audit-github-browser.ts` requires the real verified row and local DEMO credentials. It checks the actual summary/leaderboard/detail at localhost:3100, or set `GITHUB_LIVE_BASE_URL=http://localhost:3000` for a manually started web server. It completes only the labelled DEMO student's synthetic required profile links; it never fabricates GitHub ownership or metrics. Next allows only one dev server per app directory: stop a port-3000 dev server before running the standard Playwright suite on 3100.
