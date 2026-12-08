import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { problems } from "./catalog";
import { taskKindEnum, taskSourceEnum, taskStatusEnum } from "./enums";
import { problemLists } from "./lists";
import { applications, papers, projectTasks } from "./projects";
import { profiles } from "./users";

export const dailyPlans = pgTable(
  "daily_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    planDate: date("plan_date", { mode: "string" }).notNull(),
    availableMinutes: integer("available_minutes").notNull(),
    generatedAt: timestamp("generated_at", { withTimezone: true }),
    generatorVersion: integer("generator_version").notNull().default(1),
    reflection: text("reflection"),
    mood: integer("mood"),
  },
  (t) => [uniqueIndex("daily_plans_user_date_uq").on(t.userId, t.planDate)],
);

// Typed nullable FKs per kind keep referential integrity; dedupe_key keeps one row per thing per day.
export const taskItems = pgTable(
  "task_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dailyPlanId: uuid("daily_plan_id")
      .notNull()
      .references(() => dailyPlans.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    kind: taskKindEnum("kind").notNull(),
    problemId: integer("problem_id").references(() => problems.id),
    paperId: uuid("paper_id").references(() => papers.id, { onDelete: "cascade" }),
    projectTaskId: uuid("project_task_id").references(() => projectTasks.id, {
      onDelete: "cascade",
    }),
    applicationId: uuid("application_id").references(() => applications.id, {
      onDelete: "cascade",
    }),
    listId: uuid("list_id").references(() => problemLists.id, { onDelete: "set null" }),
    dedupeKey: text("dedupe_key").notNull(),
    title: text("title").notNull(),
    subGoal: text("sub_goal"),
    estMinutes: integer("est_minutes").notNull(),
    groupLabel: text("group_label"),
    position: text("position").notNull(),
    status: taskStatusEnum("status").notNull().default("todo"),
    source: taskSourceEnum("source").notNull(),
    pinned: boolean("pinned").notNull().default(false),
    carryCount: integer("carry_count").notNull().default(0),
    originDate: date("origin_date", { mode: "string" }).notNull(),
    carriedFromId: uuid("carried_from_id"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    writeback: jsonb("writeback"),
  },
  (t) => [
    uniqueIndex("task_items_dedupe_uq").on(t.dailyPlanId, t.dedupeKey),
    index("task_items_plan_order_idx").on(t.dailyPlanId, t.position),
    check(
      "task_ref_ck",
      sql`(${t.kind} IN ('problem', 'review') AND ${t.problemId} IS NOT NULL)
        OR (${t.kind} = 'paper' AND ${t.paperId} IS NOT NULL)
        OR (${t.kind} = 'project_task' AND ${t.projectTaskId} IS NOT NULL)
        OR (${t.kind} = 'application' AND ${t.applicationId} IS NOT NULL)
        OR (${t.kind} = 'custom')`,
    ),
  ],
);
