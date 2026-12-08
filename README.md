# Offerbound

Help you find a job: a daily interview-prep planner that turns problem lists and deadlines into a plan for today.

- Requirements: [docs/requirements/2026-12-08-initial.md](docs/requirements/2026-12-08-initial.md)
- Design (v0.1): [docs/design/2026-12-08-initial.md](docs/design/2026-12-08-initial.md)
- Progress: [docs/notes/progress.md](docs/notes/progress.md)

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, shadcn/ui, Drizzle ORM on Postgres (Supabase in production), Vitest and Playwright.

## Run locally

Needs Node 22, pnpm 10 and Postgres 16.

```bash
pnpm install
./scripts/test-db.sh            # starts local Postgres 16, creates dev/test/e2e databases, runs migrations
cp .env.example .env.local      # then set ALLOWED_EMAILS and DEV_AUTH_SECRET (openssl rand -hex 32)
pnpm db:seed                    # loads the problem catalog and NeetCode presets into DATABASE_URL
pnpm dev                        # http://localhost:3000, sign in with an allowlisted email
```

`scripts/test-db.sh` uses the Debian `pg_ctlcluster` layout and runs as root. With another Postgres setup, create `offerbound_dev`, `offerbound_test` and `offerbound_e2e` yourself, then run `DATABASE_URL=... pnpm exec drizzle-kit migrate` for each.

### Auth modes

- `AUTH_MODE=supabase` (default, production): GitHub OAuth through Supabase Auth. Only emails in `ALLOWED_EMAILS` get in.
- `AUTH_MODE=dev`: email-only sign-in with a signed cookie, for local work and e2e tests. It is active only under `next dev` or with `E2E=1`, and the server refuses to start if it is set on Vercel.

## Checks

| Command             | What it runs                                                 |
| ------------------- | ------------------------------------------------------------ |
| `pnpm lint`         | ESLint                                                       |
| `pnpm typecheck`    | Route type generation and `tsc`                              |
| `pnpm format:check` | Prettier                                                     |
| `pnpm test:unit`    | Vitest unit tests                                            |
| `pnpm test:unit:tz` | Date tests under four process time zones                     |
| `pnpm test:int`     | Integration tests against `TEST_DATABASE_URL`                |
| `pnpm test:e2e`     | Production build, then Playwright against `E2E_DATABASE_URL` |

```bash
export TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/offerbound_test
pnpm test:int
pnpm test:e2e
```

CI (`.github/workflows/ci.yml`) runs all of these on every pull request with a Postgres 16 service.

## Database

- Schema: `src/server/db/schema/*`. After changing it, run `pnpm exec drizzle-kit generate --name <change>` and commit the new file in `drizzle/`.
- Catalog data lives in `data/`. `pnpm data:build` rebuilds the NeetCode files from `data/raw/`; `pnpm data:fetch` downloads the full LeetCode catalog to `data/problems.snapshot.json` (optional; the seed uses it when present). `pnpm db:seed` is idempotent.
- On Supabase, run the migrations with `DIRECT_URL` (port 5432), then `supabase/policies.sql` once. It adds the `profiles → auth.users` foreign key and row-level security.
