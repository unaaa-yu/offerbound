import { date, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { profiles } from "./users";

export const pets = pgTable("pets", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => profiles.id, { onDelete: "cascade" }),
  name: text("name").notNull().default("Tuanzi"),
  fullness: integer("fullness").notNull(),
  fullnessOn: date("fullness_on", { mode: "string" }).notNull(),
  xpConverted: integer("xp_converted").notNull().default(0),
  coinsSpent: integer("coins_spent").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
