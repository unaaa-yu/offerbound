import { sql } from "drizzle-orm";
import { boolean, date, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { weightModeEnum } from "./enums";

export type DifficultyWeights = { Easy: number; Medium: number; Hard: number };
export type EstMinutes = {
  Easy: number;
  Medium: number;
  Hard: number;
  review: number;
  paper: number;
};

// In production `id` equals auth.users.id; that FK lives in supabase/policies.sql.
export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull().unique(),
  displayName: text("display_name"),
  timezone: text("timezone").notNull().default("America/Los_Angeles"),
  dailyAvailableMinutes: integer("daily_available_minutes").notNull().default(180),
  restWeekdays: integer("rest_weekdays")
    .array()
    .notNull()
    .default(sql`'{0}'`),
  bufferDays: integer("buffer_days").notNull().default(7),
  weightMode: weightModeEnum("weight_mode").notNull().default("by_difficulty"),
  difficultyWeights: jsonb("difficulty_weights")
    .$type<DifficultyWeights>()
    .notNull()
    .default({ Easy: 1, Medium: 2, Hard: 3 }),
  estMinutes: jsonb("est_minutes")
    .$type<EstMinutes>()
    .notNull()
    .default({ Easy: 20, Medium: 35, Hard: 50, review: 15, paper: 45 }),
  hidePremium: boolean("hide_premium").notNull().default(true),
  onboarding: jsonb("onboarding"),
  lastPlanDate: date("last_plan_date", { mode: "string" }),
  lastRecsDate: date("last_recs_date", { mode: "string" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
