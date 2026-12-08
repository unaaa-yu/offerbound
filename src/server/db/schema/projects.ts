import { sql } from "drizzle-orm";
import {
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

import { appStageEnum, paperStatusEnum, projectStatusEnum } from "./enums";
import { profiles } from "./users";

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  goal: text("goal"),
  repoUrl: text("repo_url"),
  status: projectStatusEnum("status").notNull().default("planning"),
  targetDate: date("target_date", { mode: "string" }),
  position: text("position").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const milestones = pgTable("milestones", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull(),
  title: text("title").notNull(),
  dueDate: date("due_date", { mode: "string" }),
  position: text("position").notNull(),
  doneAt: timestamp("done_at", { withTimezone: true }),
});

export const projectTasks = pgTable(
  "project_tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    milestoneId: uuid("milestone_id").references(() => milestones.id, { onDelete: "set null" }),
    userId: uuid("user_id").notNull(),
    title: text("title").notNull(),
    estMinutes: integer("est_minutes"),
    position: text("position").notNull(),
    doneAt: timestamp("done_at", { withTimezone: true }),
  },
  (t) => [index("ptasks_project_idx").on(t.projectId, t.position)],
);

export type PaperSection = { id: string; title: string; done: boolean };

export const papers = pgTable(
  "papers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    arxivId: text("arxiv_id"),
    url: text("url"),
    topics: text("topics")
      .array()
      .notNull()
      .default(sql`'{}'`),
    status: paperStatusEnum("status").notNull().default("to_read"),
    priority: integer("priority").notNull().default(2),
    sections: jsonb("sections").$type<PaperSection[]>().notNull().default([]),
    notes: text("notes"),
    takeaways: text("takeaways"),
    aiSummary: text("ai_summary"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("papers_arxiv_uq")
      .on(t.userId, t.arxivId)
      .where(sql`${t.arxivId} IS NOT NULL`),
  ],
);

export const applications = pgTable(
  "applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    company: text("company").notNull(),
    role: text("role").notNull(),
    url: text("url"),
    stage: appStageEnum("stage").notNull().default("wishlist"),
    position: text("position").notNull(),
    appliedOn: date("applied_on", { mode: "string" }),
    nextStep: text("next_step"),
    nextStepOn: date("next_step_on", { mode: "string" }),
    notes: text("notes"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("apps_next_step_idx").on(t.userId, t.nextStepOn)],
);
