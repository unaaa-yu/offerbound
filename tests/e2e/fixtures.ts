import { test as base, expect, type Page } from "@playwright/test";
import postgres from "postgres";

export const E2E_EMAIL = "e2e@example.com";

export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/offerbound_e2e";
const CATALOG = ["patterns", "problems", "preset_lists", "preset_list_items"];

/** Empties every user table; the catalog seeded in global-setup stays. */
export async function resetDb() {
  const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> ALL(${CATALOG})`;
    const tables = rows.map((r) => `"public"."${r.tablename}"`).join(", ");
    if (tables) await sql.unsafe(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
  } finally {
    await sql.end();
  }
}

export async function updateProfile(email: string, set: { hide_premium?: boolean }) {
  const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`UPDATE profiles SET ${sql(set)} WHERE email = ${email}`;
  } finally {
    await sql.end();
  }
}

/** Pins the server clock for this browser context (honored only when E2E=1). */
export async function setNow(page: Page, iso: string) {
  await page
    .context()
    .addCookies([{ name: "x-test-now", value: iso, url: "http://localhost:3100" }]);
}

export async function devLogin(page: Page, email = E2E_EMAIL) {
  await page.goto("/login");
  await expect
    .poll(async () => (await page.context().cookies()).some((c) => c.name === "tz"))
    .toBe(true);
  await page.getByLabel("Email (dev mode)").fill(email);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export const test = base.extend<{ cleanDb: void }>({
  cleanDb: [
    async ({}, use) => {
      await resetDb();
      await use();
    },
    { auto: true },
  ],
});

export { expect };
