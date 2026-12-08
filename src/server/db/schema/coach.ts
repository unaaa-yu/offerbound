import { sql } from "drizzle-orm";
import {
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { problems } from "./catalog";
import {
  changeOpEnum,
  decisionEnum,
  proposalKindEnum,
  proposalStatusEnum,
  recStatusEnum,
} from "./enums";
import { problemLists } from "./lists";
import { profiles } from "./users";

export const aiCalls = pgTable(
  "ai_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    feature: text("feature").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    cacheReadTokens: integer("cache_read_tokens"),
    cacheWriteTokens: integer("cache_write_tokens"),
    costUsd: numeric("cost_usd", { precision: 10, scale: 5 }),
    stopReason: text("stop_reason"),
    invalidIdCount: integer("invalid_id_count").default(0),
    attempt: integer("attempt").notNull().default(1),
    latencyMs: integer("latency_ms"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("ai_calls_user_day_idx").on(t.userId, t.createdAt)],
);

export const recommendations = pgTable(
  "recommendations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    problemId: integer("problem_id")
      .notNull()
      .references(() => problems.id),
    patternSlug: text("pattern_slug").notNull(),
    reason: text("reason").notNull(),
    weaknessScore: real("weakness_score").notNull(),
    batchId: uuid("batch_id").notNull(),
    status: recStatusEnum("status").notNull().default("pending"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    suppressUntil: date("suppress_until", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("rec_pending_uq")
      .on(t.userId, t.problemId)
      .where(sql`${t.status} = 'pending'`),
    index("rec_user_status_idx").on(t.userId, t.status),
  ],
);

export const aiListProposals = pgTable(
  "ai_list_proposals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    listId: uuid("list_id").references(() => problemLists.id, { onDelete: "cascade" }),
    kind: proposalKindEnum("kind").notNull(),
    status: proposalStatusEnum("status").notNull().default("pending"),
    summary: text("summary"),
    inputHash: text("input_hash").notNull(),
    inputSnapshot: jsonb("input_snapshot").notNull(),
    aiCallId: uuid("ai_call_id").references(() => aiCalls.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("proposal_user_idx").on(t.userId, t.status)],
);

export const aiProposalChanges = pgTable(
  "ai_proposal_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proposalId: uuid("proposal_id")
      .notNull()
      .references(() => aiListProposals.id, { onDelete: "cascade" }),
    op: changeOpEnum("op").notNull(),
    problemId: integer("problem_id")
      .notNull()
      .references(() => problems.id),
    patternSlug: text("pattern_slug"),
    afterProblemId: integer("after_problem_id"),
    reason: text("reason").notNull(),
    decision: decisionEnum("decision").notNull().default("pending"),
    sortOrder: integer("sort_order").notNull(),
  },
  (t) => [uniqueIndex("change_uq").on(t.proposalId, t.op, t.problemId)],
);
