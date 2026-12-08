# Progress

## Current milestone: M0 foundation

Plan: [docs/plans/2026-12-08-m0-foundation.md](../plans/2026-12-08-m0-foundation.md)

### Done
- Scaffold: Next 16.5.1, React 19.3, Tailwind 4.3, ESLint 10, Prettier.

### Decisions and deviations
- `cacheComponents` is off. Every app page reads the session cookie and must be dynamic, so the default request-time rendering is simpler than wrapping each read in `<Suspense>`.
- The shadcn registry (ui.shadcn.com) is blocked in the build sandbox, so the `button`, `input`, `label` and `card` components were written by hand from the shadcn new-york source. `components.json` is in place for future `shadcn add` runs from a normal machine.
- No `postcss.config.mjs`: the Next 16 scaffold wires Tailwind through the `@tailwindcss/turbopack` loader in `next.config.ts`.

### Next
- M0 steps 2–12.
