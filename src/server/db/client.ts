import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { env } from "@/env";

import * as schema from "./schema";

export type Db = ReturnType<typeof createDb>;

// prepare:false is required by the Supabase transaction pooler.
export function createDb(url: string) {
  const client = postgres(url, { prepare: false, max: 10 });
  return drizzle(client, { schema });
}

const globalForDb = globalThis as unknown as { db?: Db };

export function db(): Db {
  globalForDb.db ??= createDb(env().DATABASE_URL);
  return globalForDb.db;
}
