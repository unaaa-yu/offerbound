import { test as base, expect, type Page } from "@playwright/test";
import postgres from "postgres";

export const E2E_EMAIL = "e2e@example.com";

export async function resetDb() {
  const url =
    process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/offerbound_e2e";
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
    const tables = rows.map((r) => `"public"."${r.tablename}"`).join(", ");
    if (tables) await sql.unsafe(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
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
