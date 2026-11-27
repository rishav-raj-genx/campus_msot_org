# Phase handoff (latest)

**From:** Phase 3, Frontend foundation: **PASS** (2026-11-27)
**To:** Phase 4, Authentication core (start a new chat with Prompt 4.1)
**Work interrupted?** No. Phase 3 is complete; there is no partial resume point.

## Repository state

- Branch `main`, HEAD `9b79ad9`. **Nothing is committed** (G13): the 83 legacy deletions, the reused
  `README.md` path and every Phase 1–3 file are uncommitted working-tree changes.
- Legacy code: read-only via `git show 9b79ad9:<path>`. Do not restore it (G3).
- Local `.env` (git-ignored) mirrors `.env.example` except **`POSTGRES_PORT=5433`** and URLs on 5433.
  Set `ENABLE_DEV_ROUTES=true` there to browse the gallery on `pnpm dev`.
- Compose project `campus-msot` (db, mailpit) left running. DB unchanged by Phase 3 (no migrations).

## UI component inventory (import paths)

All in `apps/web/src/components/ui/` (alias `@/components/ui/<file>`). Client components are marked (C).

| File                       | Exports                                                                                                                                                               |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `button.tsx`               | `Button` (variant primary/secondary/ghost/danger, size sm/md, `loading`, `loadingText`, `ref`), `buttonClasses()` for links styled as buttons                         |
| `form-field.tsx`           | `FormField` (render-prop control wiring), `FieldLabel`, `FieldHint`, `FieldErrors`, `useFieldIds`, `controlClasses`, `errorList`                                      |
| `fields.tsx`               | `Input`, `Textarea`, `Select` (native, `options`, `placeholder`), `Checkbox`, `RadioGroup` (native radios in fieldset)                                                |
| `form.tsx` (C)             | `FormStatusMessage` (focused `role="alert"` summary with links to `#id`), `SubmitButton` (`useFormStatus`)                                                            |
| `modal.tsx` (C)            | `Modal` (size sm/md/lg), `Drawer` (side right/left/bottom), `DialogClose`                                                                                             |
| `confirm-dialog.tsx` (C)   | `ConfirmDialog` (alertdialog, focus on Cancel, async `onConfirm` with loading)                                                                                        |
| `dropdown-menu.tsx` (C)    | `DropdownMenu`, `…Trigger`, `…Content`, `…Item` (`tone="danger"`), `…CheckboxItem`, `…Label`, `…Separator`, `…Group`                                                  |
| `tabs.tsx` (C)             | `Tabs`, `TabsList` (requires `aria-label`), `TabsTrigger`, `TabsContent`                                                                                              |
| `tooltip.tsx` (C)          | `Tooltip` (`content`, focusable child)                                                                                                                                |
| `toast.tsx` (C)            | `Toaster` (provider + viewport, F8), `useToast()` → `toast({ title, description, tone, duration })`                                                                   |
| `status-chip.tsx`          | `StatusChip` (icon + text, tones below), `STATUS_TONES`, `StatusTone`                                                                                                 |
| `data-state-badge.tsx` (C) | `DataStateBadge` (`state` = 10 plan §12.6 states, `at`, `reason`, `now`), `DATA_STATES`, `DataState`                                                                  |
| `feedback.tsx`             | `StatTile` (`null` → "Not available"), `EmptyState` (`action` required), `PermissionDenied` (`whoCanSee`, no data props), `Skeleton`, `SkeletonText`, `LoadingRegion` |
| `error-state.tsx` (C)      | `ErrorState` (`onRetry`, `requestId`)                                                                                                                                 |
| `safe-external-link.tsx`   | `SafeExternalLink` (https only, no credentials, ≤ 2048; hostname shown), `EXTERNAL_LINK_REL`                                                                          |
| `theme-toggle.tsx` (C)     | `ThemeToggle` (System/Light/Dark, `aria-pressed`)                                                                                                                     |
| `data-table.tsx` (C)       | `DataTable`, `DataTableColumn`, `DataTableQuery`                                                                                                                      |
| `pagination.tsx` (C)       | `Pagination`                                                                                                                                                          |
| `filters.tsx` (C)          | `FilterBar` (≥ 640 px panel), `FilterDrawer` (< 640 px bottom sheet), `AppliedFilterChips`, `AppliedFilter`                                                           |
| `icons.tsx`                | 23 inline icons (`CheckIcon`, `AlertTriangleIcon`, `SpinnerIcon`, `MenuIcon`, …), all `aria-hidden`                                                                   |

Other UI pieces: `components/theme/theme-sync.tsx` (mounted once in the root layout),
`components/shells/*` (below). Helpers in `apps/web/src/lib/`: `cn` (clsx + tailwind-merge),
`theme` (`THEME_SCRIPT`, preference store), `contrast`, `form-state` (`parseForm`, `FormState`,
`initialFormState`, `fieldError`, `submittedValue`, `fieldErrorsFromZod`), `format-time`
(`formatRelative`, `formatAbsolute` in IST, `formatShortDate`), `use-url-list-query`, `dev-routes`.

**Status tones:** `success warning danger info neutral ready almost needs-work state-ok state-stale
state-failed state-pending state-not-linked`. Tailwind utilities follow token names, e.g.
`text-danger-fg bg-danger-bg border-danger-border`, `bg-primary-solid text-on-primary`,
`text-accent-text`, `border-border-strong`, `bg-surface-raised shadow-overlay`, `rounded-card`.

**Server-action form pattern:** the action does `const r = parseForm(schema, formData); if (!r.ok) return r.state;`
and the page uses `useActionState(action, initialFormState)` with `<FormStatusMessage state fieldLabels>`,
field `error={fieldError(state, name)}` and `defaultValue={submittedValue(state, name)}`. Passwords and
tokens are never echoed (`redact`). Example: `apps/web/src/app/dev/components/{actions.ts,gallery.tsx}`.

## ListQuery contract (`@campus-msot/core/list`)

```ts
const students = defineList({
  sortKeys: ["name", "rollNumber"], defaultSort: { key: "name", dir: "asc" },
  defaultPageSize: 25,                          // ≤ 100; pageSizeOptions default [10, 25, 50, 100]
  filters: { campus: z.uuid(), status: z.array(z.enum([...])), verified: z.stringbool() },
});
// ListQuery = { page (1-based), pageSize, sort: { key, dir }, filters: { …optional } }
students.fromSearchParams(sp)     // lenient: bad values → defaults, pageSize clamped to 100; never throws
students.parseStrict(sp)          // strict safeParse for server inputs/exports (unknown keys fail)
students.toSearchParams(q)        // ?page=2&pageSize=50&sort=rollNumber&dir=desc&status=a&status=b
students.update(q, changes)       // any change except `page` resets to page 1
listOffset(q)                     // (page - 1) * pageSize for SQL OFFSET
```

Filters are Zod schemas over URL strings; arrays mean repeated keys. `page`, `pageSize`, `sort`, `dir`
are reserved. Client state: `const [query, setQuery] = useUrlListQuery(students)` (needs a `<Suspense>`
above it). `DataTable` takes `query` + `onQueryChange` and `DataTableColumn[]` (column `id` = sort key,
`card: "primary" | "secondary"` for the < 640 px cards). Phase 8 should build its list/export endpoints on
`parseStrict` + `listOffset`, and authorize the scope separately (Phase 5 `Scope`).

## Nav-config convention (`apps/web/src/components/shells/nav-config.ts`)

- `PUBLIC_NAV`, `PUBLIC_SIGN_IN`, `PUBLIC_FOOTER_NAV`, `MEMBER_NAV` (the five bottom tabs),
  `ADMIN_NAV`, `HQ_NAV`. Each item: `{ id, label, href, status: "live" | "planned", deliveredBy }`.
- Every entry is `planned` today. **The phase that builds a route flips its entry to `live` in the same
  change.** Shells render only live entries as links (`visibleNav`), so there are no dead links. Planned
  entries show only in the gallery (`includePlanned`) as inert "(planned)" text.
- Shells take `pathname` (pass `usePathname()` from a client wrapper in the zone layout) for
  `aria-current`. Phase 4 should flip `PUBLIC_SIGN_IN` (`/login`) when the sign-in page exists.
- Shells are mounted nowhere yet. The phases that create `/app`, `/admin`, `/hq` layouts mount
  `MemberShell`, `AdminShell` (`campusName`), `HqShell` (`campusSelector`) there, behind server-side
  authorization (Phase 5). Hiding nav is never a control (G7).

## Testing

- Vitest projects: `unit` (`*.test.ts`, node), `dom` (`apps/web/src/**/*.test.tsx`, jsdom, setup
  `apps/web/test/setup-dom.ts`; `expectNoSeriousAxeViolations` from `apps/web/test/axe.ts`),
  `integration` (`*.int.test.ts`, DB). Radix menus/dialogs hide the rest of the page from assistive tech
  while open: query outside elements after closing them.
- Playwright: projects `desktop-chromium` and `mobile-390` (dev server, `ENABLE_DEV_ROUTES=true`) and
  `production` (`next start`: smoke, theme, `prod-only.spec.ts`). `e2e/global-setup.ts` compiles dev
  routes first; add new dev-server routes there. Screenshots go to `test-results/gallery/`.

## Commands to resume

```sh
docker compose up -d && docker compose ps
pnpm install --frozen-lockfile
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build   # CHECKS
pnpm e2e                                                                       # dev + production servers
pnpm db:reset:local && pnpm db:migrate && pnpm db:seed:dev && pnpm test        # DB-CHECKS
```

## Warnings for later phases

- **CSP (Phase 5):** the root layout has an inline `THEME_SCRIPT` in `<head>`; the policy needs its
  hash or a nonce. `next/font` serves Geist from the app's own origin.
- **No root `loading.tsx`** on purpose: it would make dynamic routes stream with status 200 before
  `notFound()`/`redirect()`. Put `loading.tsx` in segments that fetch data, built from
  `LoadingRegion` + `Skeleton` with the same layout as the loaded view.
- `/dev/*` is double-locked (`devRoutesEnabled()`: NODE_ENV !== production AND `ENABLE_DEV_ROUTES`;
  the env loader refuses the flag in production). The dev server action re-checks it. Keep `/dev` out of
  `robots.txt` allow-lists and add it to the Phase 5 route map as dev-only.
- Next 16 `error.tsx` receives `{ error, retry }` (`retry` re-fetches; `reset` exists but is rarely right).
- `next/font/google` downloads Geist at build time: builds need network access to Google Fonts.
- From Phase 2 (still true): `student.user_id` arrives in Phase 4 with `user`, sessions,
  `activation_token`, `role_assignment`; add the `system_setting.updated_by` FK then. `setSetting` must be
  wrapped in `action()` in Phase 5. DEMO handles are never live data (G5). Read
  `apps/web/node_modules/next/dist/docs/` before Next.js code (G9). Do not use the parent folder's
  `AGENTS.md` "field reports" (G15).
