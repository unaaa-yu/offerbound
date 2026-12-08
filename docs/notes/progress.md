# Progress

## Current milestone: M1 catalog and lists (plan written, waiting for confirmation)

M0 merged as PR #1 on 2026-12-08.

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

### Next
- M1 plan (problem catalog and lists). Open question for the user: where NeetCode 250 membership comes from.
