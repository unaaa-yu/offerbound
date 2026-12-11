# Progress

## Current milestone: M3 daily hub (PR A merged as #7; PR B open, waiting for merge)

Plan: [docs/plans/2026-12-11-m3-daily-hub.md](../plans/2026-12-11-m3-daily-hub.md) (deviations under "执行中的偏差")

### Done (PR A, merged as #7 on 2026-12-11)
- `domain/planner.ts`: `planDay` (carry-over, top-up by list priority, dedupe), `canUncomplete`, `nextCandidate`, with property tests.
- `daily-plan.service.ts`: `ensureDailyPlan` (transaction-scoped advisory lock), `recomputeTodayForList`, `addToToday`, skip/unskip/delete/reorder, `setAvailableMinutes`, `moveExtrasToTomorrow`, `pullOneMore`.
- `task-completion.service.ts`: complete and undo (today and yesterday only); problem tasks write a log through `logPractice`. Logging elsewhere ticks off today's task; deleting the log reopens it.
- `todayDonePoints` now counts problems first solved today.
- `/today`: time budget with overload warning, list status strip and behind banner, grouped task board with drag, QuickLog completion, add task or problem.

### Done (PR B)
- `resolveCarried`: Keep pins the task and restarts its count; Reschedule moves it to a later day with a fresh count; Drop skips it and sends a list problem to the back of its list.
- The planner leaves problems already scheduled on a later day for that day (`scheduledLater`), so rescheduled problems aren't planned twice.
- `saveReflection` (today or earlier) and `getCalendarMonth` (Monday-first weeks, done/total, reflection, mood).
- `/today`: carried prompt, rest-day and all-done banners with Pull 1 more, empty state for lists without a deadline, reflection card with mood.
- `/calendar` month view and `/today/[date]` (read-only; yesterday's completions can still be undone). Calendar is in the nav.

### Next
- After PR B merges: M4 plan (papers and projects, "+ Today" from any source).

## Custom error tags (merged as PR #4 on 2026-12-11)

M2 merged as PR #3 on 2026-12-08.

Plan: [docs/plans/2026-12-08-m2-custom-error-tags.md](../plans/2026-12-08-m2-custom-error-tags.md)

### Done
- `error_tags` table (migration `0002_custom_error_tags`, RLS in `supabase/policies.sql`); `practice_log_tags.error_tag_id` with a check that an error tag is either built-in or custom.
- `error-tags.service.ts`: create, rename, delete, list (30 per user, 40 characters, unique ignoring case, no clash with built-in labels). `logPractice` and `updateLog` take `customErrorTagIds` and check ownership; `listLogs` returns and filters by custom tags.
- QuickLog: custom chips plus "+ Custom" to add one inline. `/log`: custom tags in the filter and table, "Custom tags" dialog to rename or delete.
- Tests: 6 integration tests, 1 e2e test.

## M2 practice log (merged)

M0 merged as PR #1 and M1 as PR #2 on 2026-12-08.

Plan: [docs/plans/2026-12-08-m2-practice-log.md](../plans/2026-12-08-m2-practice-log.md)


### Done
- `domain/status.ts`: `deriveStatus` (only up, manual override wins, never derives mastered) and `recomputeProgress`, with property tests.
- `practice.service.ts`: `logPractice`, `updateLog`, `deleteLog`; each rebuilds `user_problems` from the remaining logs, keeping a manual status. `queries/logs.ts`: `listLogs` with filters and keyset paging.
- QuickLog dialog with a global `L` shortcut and a header button; ARIA combobox for problems; 1–4 picks the outcome, Enter submits. List rows have a Log button that prefills the problem.
- `/log` page: URL filters (dates, pattern, outcome, error type), table, edit (QuickLog in edit mode), delete with confirmation, Load more.
- Tests: unit (status), integration (8 practice tests), e2e (keyboard-only log, shortcut quiet while typing, list-row log, edit, filter, delete restores status).

### Decisions and deviations
- See "执行中的偏差" in the M2 plan.

## M1 catalog and lists (merged)

Plan: [docs/plans/2026-12-08-m1-catalog-lists.md](../plans/2026-12-08-m1-catalog-lists.md) (see "执行中的偏差" for deviations)

### Done
- Data: 436 problems (420 from NeetCode site data, 16 NC250 extras from LeetCode), 18 patterns, NC150 (28/101/21) and NC250 (59/156/35) presets. Four LeetCode corrections in `data/raw/leetcode-overrides.json`.
- `scripts/build-neetcode.ts`, `scripts/fetch-leetcode.ts` (not run yet), idempotent `scripts/seed.ts` (`pnpm db:seed`), migration `0001_title_trgm`.
- Domain: `quota.ts` (design §5.2, golden 4.51 pts/day for NC150 on 2026-12-08 → 2027-02-28), `ordering.ts` (fractional keys, compare by code unit).
- Service, queries and server actions for lists: create from preset or empty, rename, deadline, active, priority, archive, delete, add by search, remove, reorder within and across pattern groups, status.
- UI: `/lists`, `/lists/new`, `/lists/[id]` with quota summary, filters, grouped and flat views, dnd-kit drag, search dialog.
- Tests: unit (quota, ordering, placement, data invariants), integration (seed, list service), e2e (golden quota, deadline change, drag in flat order, drag across groups, status, search add).

### Decisions and deviations
- Preset lists skip premium problems when `hidePremium` is on (the default), so NC150 becomes 143 items.
- Native `<select>` instead of shadcn `command`/`popover`; no `cmdk` dependency.
- Drag is disabled while a status or difficulty filter is active, so a drop never lands between hidden items.
- Positions use `COLLATE "C"` in SQL and `comparePositions` in JS.

### Next
- After this merge: M3 plan (daily hub / Today).
- Optional: run `pnpm data:fetch` for the full LeetCode catalog, then `pnpm db:seed`.

## M0 foundation (merged)

Plan: [docs/plans/2026-12-08-m0-foundation.md](../plans/2026-12-08-m0-foundation.md)

### Done
- Scaffold: Next 16.5.1, React 19.3, Tailwind 4.3, shadcn/ui base components, ESLint 10, Prettier.
- `src/env.ts` (Zod), `src/server/clock.ts`, `src/server/domain/dates.ts` with unit and property tests under four time zones.
- Drizzle schema for all 22 tables, `drizzle/0000_init.sql`, `supabase/policies.sql` (checked against a local auth shim: user 1 sees only their own rows; idempotent), `scripts/test-db.sh`.
- Auth: dev mode (signed cookie, uuid v5 profile id) and Supabase GitHub OAuth; allowlist in `proxy.ts` and `getSessionUser()`; server exits on start when `AUTH_MODE=dev` and `VERCEL` are both set.
- `Result<T>` and `makeAction()` wrapper; app shell with sidebar, local date header and sign out; empty `/today`.
- Vitest (unit, integration), Playwright (8 e2e tests, including a second server without `E2E=1`), GitHub Actions CI.

### Decisions and deviations
- `cacheComponents` is off. Every app page reads the session cookie and must be dynamic, so request-time rendering is simpler than wrapping each read in `<Suspense>`. `getSessionUser()` calls `connection()` so pages that use it are never prerendered.
- The shadcn registry (ui.shadcn.com) is blocked in the build sandbox, so `button`, `input`, `label` and `card` were written by hand from the shadcn new-york source. `components.json` is in place for future `shadcn add` runs.
- No `postcss.config.mjs`: the Next 16 scaffold wires Tailwind through the `@tailwindcss/turbopack` loader.
- Files added beyond the plan's list: `src/app/auth/github/route.ts` (starts OAuth), `src/server/auth/profile.ts` (first-login profile upsert, tz cookie), `src/app/(auth)/login/tz-cookie.tsx`, `src/components/shell/nav.tsx`, `src/server/actions/action.ts`, `tests/unit/dev-auth.test.ts`.
- A third local database, `offerbound_e2e`, keeps Playwright data apart from integration tests.
- `profiles.email` is unique.
- Supabase mode is covered only by the login page render and unit tests; the real OAuth round trip is checked at task 33 once the Supabase project exists.

