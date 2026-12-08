import {
  boolean,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { patterns, presetLists, problems } from "./catalog";
import { itemOriginEnum, listSourceEnum, problemStatusEnum, weightModeEnum } from "./enums";
import { profiles } from "./users";

// Status is per user × problem, so a problem shared by several lists has one status.
export const userProblems = pgTable(
  "user_problems",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    problemId: integer("problem_id")
      .notNull()
      .references(() => problems.id),
    status: problemStatusEnum("status").notNull().default("not_started"),
    attemptsCount: integer("attempts_count").notNull().default(0),
    firstSolvedOn: date("first_solved_on", { mode: "string" }),
    lastAttemptOn: date("last_attempt_on", { mode: "string" }),
    statusOverridden: boolean("status_overridden").notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.problemId] }),
    index("user_problems_status_idx").on(t.userId, t.status),
  ],
);

export const problemLists = pgTable(
  "problem_lists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    source: listSourceEnum("source").notNull(),
    presetKey: text("preset_key").references(() => presetLists.key),
    deadline: date("deadline", { mode: "string" }),
    bufferDays: integer("buffer_days"),
    weightMode: weightModeEnum("weight_mode"),
    isActive: boolean("is_active").notNull().default(true),
    priority: integer("priority").notNull().default(0),
    // Progress baseline, reset when the list is created or its deadline changes.
    anchorDate: date("anchor_date", { mode: "string" }).notNull(),
    anchorDonePoints: real("anchor_done_points").notNull().default(0),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("problem_lists_user_idx").on(t.userId, t.isActive)],
);

export const listItems = pgTable(
  "list_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listId: uuid("list_id")
      .notNull()
      .references(() => problemLists.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    problemId: integer("problem_id")
      .notNull()
      .references(() => problems.id),
    patternSlug: text("pattern_slug")
      .notNull()
      .references(() => patterns.slug),
    position: text("position").notNull(),
    origin: itemOriginEnum("origin").notNull(),
    note: text("note"),
    addedAt: timestamp("added_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("list_items_list_problem_uq").on(t.listId, t.problemId),
    index("list_items_order_idx").on(t.listId, t.position),
  ],
);
