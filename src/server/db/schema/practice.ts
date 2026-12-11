import { sql } from "drizzle-orm";
import {
  boolean,
  check,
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

import { patterns, problems } from "./catalog";
import { errorTypeEnum, logSourceEnum, outcomeEnum } from "./enums";
import { problemLists } from "./lists";
import { profiles } from "./users";

export const practiceLogs = pgTable(
  "practice_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    problemId: integer("problem_id")
      .notNull()
      .references(() => problems.id),
    practicedOn: date("practiced_on", { mode: "string" }).notNull(),
    loggedAt: timestamp("logged_at", { withTimezone: true }).defaultNow().notNull(),
    durationMin: integer("duration_min"),
    outcome: outcomeEnum("outcome").notNull(),
    attempts: integer("attempts").notNull().default(1),
    notes: text("notes"),
    source: logSourceEnum("source").notNull(),
    taskItemId: uuid("task_item_id"),
    listId: uuid("list_id").references(() => problemLists.id, { onDelete: "set null" }),
  },
  (t) => [
    index("practice_logs_user_date_idx").on(t.userId, t.practicedOn),
    index("practice_logs_user_problem_idx").on(t.userId, t.problemId),
  ],
);

export const errorTags = pgTable(
  "error_tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("error_tags_user_label_uq").on(t.userId, sql`lower(${t.label})`)],
);

export const practiceLogTags = pgTable(
  "practice_log_tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    logId: uuid("log_id")
      .notNull()
      .references(() => practiceLogs.id, { onDelete: "cascade" }),
    layer: text("layer").$type<"pattern" | "error">().notNull(),
    patternSlug: text("pattern_slug").references(() => patterns.slug),
    errorType: errorTypeEnum("error_type"),
    errorTagId: uuid("error_tag_id").references(() => errorTags.id, { onDelete: "cascade" }),
  },
  (t) => [
    check(
      "tag_layer_ck",
      sql`(${t.layer} = 'pattern' AND ${t.patternSlug} IS NOT NULL AND ${t.errorType} IS NULL AND ${t.errorTagId} IS NULL)
        OR (${t.layer} = 'error' AND ${t.patternSlug} IS NULL AND num_nonnulls(${t.errorType}, ${t.errorTagId}) = 1)`,
    ),
    index("plt_log_idx").on(t.logId),
  ],
);

export const reviewSchedules = pgTable(
  "review_schedules",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    problemId: integer("problem_id")
      .notNull()
      .references(() => problems.id),
    easeFactor: real("ease_factor").notNull().default(2.5),
    intervalDays: integer("interval_days").notNull().default(0),
    repetitions: integer("repetitions").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    dueOn: date("due_on", { mode: "string" }).notNull(),
    lastReviewedOn: date("last_reviewed_on", { mode: "string" }),
    suspended: boolean("suspended").notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.problemId] }),
    index("review_due_idx")
      .on(t.userId, t.dueOn)
      .where(sql`${t.suspended} = false`),
  ],
);

export const quotaHits = pgTable(
  "quota_hits",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);
