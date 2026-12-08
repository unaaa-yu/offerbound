import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

import { difficultyEnum } from "./enums";

export const patterns = pgTable("patterns", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull(),
});

export const problems = pgTable(
  "problems",
  {
    // LeetCode questionFrontendId
    id: integer("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    difficulty: difficultyEnum("difficulty").notNull(),
    topicTags: text("topic_tags")
      .array()
      .notNull()
      .default(sql`'{}'`),
    patternSlug: text("pattern_slug").references(() => patterns.slug),
    patternSource: text("pattern_source").$type<"neetcode" | "heuristic">(),
    isPremium: boolean("is_premium").notNull().default(false),
    acRate: real("ac_rate"),
    likes: integer("likes"),
    url: text("url").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    index("problems_pattern_diff_idx").on(t.patternSlug, t.difficulty),
    index("problems_tags_gin").using("gin", t.topicTags),
    index("problems_title_trgm").using("gin", sql`${t.title} gin_trgm_ops`),
  ],
);

export const presetLists = pgTable("preset_lists", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  version: text("version").notNull(),
});

export const presetListItems = pgTable(
  "preset_list_items",
  {
    presetKey: text("preset_key")
      .notNull()
      .references(() => presetLists.key, { onDelete: "cascade" }),
    problemId: integer("problem_id")
      .notNull()
      .references(() => problems.id),
    patternSlug: text("pattern_slug")
      .notNull()
      .references(() => patterns.slug),
    sortOrder: integer("sort_order").notNull(),
  },
  (t) => [primaryKey({ columns: [t.presetKey, t.problemId] })],
);
