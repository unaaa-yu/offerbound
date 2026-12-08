import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, beforeEach } from "vitest";

import { createDb } from "@/server/db/client";

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("TEST_DATABASE_URL is not set. Run scripts/test-db.sh first.");
if (!/test/.test(new URL(url).pathname)) {
  throw new Error(`Refusing to run integration tests against non-test database: ${url}`);
}

export const testDb = createDb(url);

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "drizzle" });
});

beforeEach(async () => {
  const rows = await testDb.execute<{ tablename: string }>(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
  );
  const tables = rows.map((r) => `"public"."${r.tablename}"`).join(", ");
  if (tables) await testDb.execute(sql.raw(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`));
});

afterAll(async () => {
  await testDb.$client.end();
});
