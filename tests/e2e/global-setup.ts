import { migrate } from "drizzle-orm/postgres-js/migrator";

import { createDb } from "../../src/server/db/client";
import { seedCatalog } from "../../scripts/seed";
import { E2E_DATABASE_URL } from "./fixtures";

export default async function globalSetup() {
  const db = createDb(E2E_DATABASE_URL);
  try {
    await migrate(db, { migrationsFolder: "drizzle" });
    await seedCatalog(db);
  } finally {
    await db.$client.end();
  }
}
