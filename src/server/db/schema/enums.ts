import { pgEnum } from "drizzle-orm/pg-core";

export const difficultyEnum = pgEnum("difficulty", ["Easy", "Medium", "Hard"]);
export const problemStatusEnum = pgEnum("problem_status", [
  "not_started",
  "attempted",
  "solved",
  "mastered",
]);
export const outcomeEnum = pgEnum("outcome", [
  "solved_alone",
  "with_hint",
  "saw_solution",
  "failed",
]);
export const errorTypeEnum = pgEnum("error_type", [
  "no_idea",
  "edge_cases",
  "complexity",
  "implementation_bug",
  "unclear_dp_state",
]);
export const listSourceEnum = pgEnum("list_source", ["preset", "manual", "ai"]);
export const itemOriginEnum = pgEnum("item_origin", ["preset", "user", "ai"]);
export const weightModeEnum = pgEnum("weight_mode", ["by_difficulty", "uniform"]);
export const logSourceEnum = pgEnum("log_source", [
  "quick",
  "daily_task",
  "review",
  "manual",
  "sync",
]);
export const recStatusEnum = pgEnum("rec_status", ["pending", "accepted", "dismissed", "expired"]);
export const proposalKindEnum = pgEnum("proposal_kind", ["init", "replan", "trim"]);
export const proposalStatusEnum = pgEnum("proposal_status", [
  "pending",
  "partially_applied",
  "applied",
  "discarded",
  "failed",
]);
export const changeOpEnum = pgEnum("change_op", ["add", "remove", "move"]);
export const decisionEnum = pgEnum("decision", ["pending", "accepted", "rejected"]);
export const projectStatusEnum = pgEnum("project_status", [
  "planning",
  "active",
  "paused",
  "done",
  "dropped",
]);
export const paperStatusEnum = pgEnum("paper_status", [
  "to_read",
  "skimmed",
  "read",
  "implemented",
]);
export const appStageEnum = pgEnum("app_stage", [
  "wishlist",
  "applied",
  "oa",
  "phone_screen",
  "onsite",
  "offer",
  "rejected",
]);
export const taskKindEnum = pgEnum("task_kind", [
  "problem",
  "review",
  "paper",
  "project_task",
  "application",
  "custom",
]);
export const taskStatusEnum = pgEnum("task_status", ["todo", "done", "skipped", "carried"]);
export const taskSourceEnum = pgEnum("task_source", [
  "auto_new",
  "auto_review",
  "auto_application",
  "carryover",
  "manual",
]);
