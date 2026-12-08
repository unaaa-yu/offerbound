CREATE TYPE "public"."app_stage" AS ENUM('wishlist', 'applied', 'oa', 'phone_screen', 'onsite', 'offer', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."change_op" AS ENUM('add', 'remove', 'move');--> statement-breakpoint
CREATE TYPE "public"."decision" AS ENUM('pending', 'accepted', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."difficulty" AS ENUM('Easy', 'Medium', 'Hard');--> statement-breakpoint
CREATE TYPE "public"."error_type" AS ENUM('no_idea', 'edge_cases', 'complexity', 'implementation_bug', 'unclear_dp_state');--> statement-breakpoint
CREATE TYPE "public"."item_origin" AS ENUM('preset', 'user', 'ai');--> statement-breakpoint
CREATE TYPE "public"."list_source" AS ENUM('preset', 'manual', 'ai');--> statement-breakpoint
CREATE TYPE "public"."log_source" AS ENUM('quick', 'daily_task', 'review', 'manual', 'sync');--> statement-breakpoint
CREATE TYPE "public"."outcome" AS ENUM('solved_alone', 'with_hint', 'saw_solution', 'failed');--> statement-breakpoint
CREATE TYPE "public"."paper_status" AS ENUM('to_read', 'skimmed', 'read', 'implemented');--> statement-breakpoint
CREATE TYPE "public"."problem_status" AS ENUM('not_started', 'attempted', 'solved', 'mastered');--> statement-breakpoint
CREATE TYPE "public"."project_status" AS ENUM('planning', 'active', 'paused', 'done', 'dropped');--> statement-breakpoint
CREATE TYPE "public"."proposal_kind" AS ENUM('init', 'replan', 'trim');--> statement-breakpoint
CREATE TYPE "public"."proposal_status" AS ENUM('pending', 'partially_applied', 'applied', 'discarded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."rec_status" AS ENUM('pending', 'accepted', 'dismissed', 'expired');--> statement-breakpoint
CREATE TYPE "public"."task_kind" AS ENUM('problem', 'review', 'paper', 'project_task', 'application', 'custom');--> statement-breakpoint
CREATE TYPE "public"."task_source" AS ENUM('auto_new', 'auto_review', 'auto_application', 'carryover', 'manual');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('todo', 'done', 'skipped', 'carried');--> statement-breakpoint
CREATE TYPE "public"."weight_mode" AS ENUM('by_difficulty', 'uniform');--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"display_name" text,
	"timezone" text DEFAULT 'America/Los_Angeles' NOT NULL,
	"daily_available_minutes" integer DEFAULT 180 NOT NULL,
	"rest_weekdays" integer[] DEFAULT '{0}' NOT NULL,
	"buffer_days" integer DEFAULT 7 NOT NULL,
	"weight_mode" "weight_mode" DEFAULT 'by_difficulty' NOT NULL,
	"difficulty_weights" jsonb DEFAULT '{"Easy":1,"Medium":2,"Hard":3}'::jsonb NOT NULL,
	"est_minutes" jsonb DEFAULT '{"Easy":20,"Medium":35,"Hard":50,"review":15,"paper":45}'::jsonb NOT NULL,
	"hide_premium" boolean DEFAULT true NOT NULL,
	"onboarding" jsonb,
	"last_plan_date" date,
	"last_recs_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "patterns" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "preset_list_items" (
	"preset_key" text NOT NULL,
	"problem_id" integer NOT NULL,
	"pattern_slug" text NOT NULL,
	"sort_order" integer NOT NULL,
	CONSTRAINT "preset_list_items_preset_key_problem_id_pk" PRIMARY KEY("preset_key","problem_id")
);
--> statement-breakpoint
CREATE TABLE "preset_lists" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"version" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "problems" (
	"id" integer PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"difficulty" "difficulty" NOT NULL,
	"topic_tags" text[] DEFAULT '{}' NOT NULL,
	"pattern_slug" text,
	"pattern_source" text,
	"is_premium" boolean DEFAULT false NOT NULL,
	"ac_rate" real,
	"likes" integer,
	"url" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "problems_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "list_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"list_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"problem_id" integer NOT NULL,
	"pattern_slug" text NOT NULL,
	"position" text NOT NULL,
	"origin" "item_origin" NOT NULL,
	"note" text,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "problem_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"source" "list_source" NOT NULL,
	"preset_key" text,
	"deadline" date,
	"buffer_days" integer,
	"weight_mode" "weight_mode",
	"is_active" boolean DEFAULT true NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"anchor_date" date NOT NULL,
	"anchor_done_points" real DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_problems" (
	"user_id" uuid NOT NULL,
	"problem_id" integer NOT NULL,
	"status" "problem_status" DEFAULT 'not_started' NOT NULL,
	"attempts_count" integer DEFAULT 0 NOT NULL,
	"first_solved_on" date,
	"last_attempt_on" date,
	"status_overridden" boolean DEFAULT false NOT NULL,
	CONSTRAINT "user_problems_user_id_problem_id_pk" PRIMARY KEY("user_id","problem_id")
);
--> statement-breakpoint
CREATE TABLE "practice_log_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"log_id" uuid NOT NULL,
	"layer" text NOT NULL,
	"pattern_slug" text,
	"error_type" "error_type",
	CONSTRAINT "tag_layer_ck" CHECK (("practice_log_tags"."layer" = 'pattern' AND "practice_log_tags"."pattern_slug" IS NOT NULL AND "practice_log_tags"."error_type" IS NULL)
        OR ("practice_log_tags"."layer" = 'error' AND "practice_log_tags"."error_type" IS NOT NULL AND "practice_log_tags"."pattern_slug" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "practice_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"problem_id" integer NOT NULL,
	"practiced_on" date NOT NULL,
	"logged_at" timestamp with time zone DEFAULT now() NOT NULL,
	"duration_min" integer,
	"outcome" "outcome" NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"notes" text,
	"source" "log_source" NOT NULL,
	"task_item_id" uuid,
	"list_id" uuid
);
--> statement-breakpoint
CREATE TABLE "review_schedules" (
	"user_id" uuid NOT NULL,
	"problem_id" integer NOT NULL,
	"ease_factor" real DEFAULT 2.5 NOT NULL,
	"interval_days" integer DEFAULT 0 NOT NULL,
	"repetitions" integer DEFAULT 0 NOT NULL,
	"lapses" integer DEFAULT 0 NOT NULL,
	"due_on" date NOT NULL,
	"last_reviewed_on" date,
	"suspended" boolean DEFAULT false NOT NULL,
	CONSTRAINT "review_schedules_user_id_problem_id_pk" PRIMARY KEY("user_id","problem_id")
);
--> statement-breakpoint
CREATE TABLE "ai_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"feature" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"cache_read_tokens" integer,
	"cache_write_tokens" integer,
	"cost_usd" numeric(10, 5),
	"stop_reason" text,
	"invalid_id_count" integer DEFAULT 0,
	"attempt" integer DEFAULT 1 NOT NULL,
	"latency_ms" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_list_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"list_id" uuid,
	"kind" "proposal_kind" NOT NULL,
	"status" "proposal_status" DEFAULT 'pending' NOT NULL,
	"summary" text,
	"input_hash" text NOT NULL,
	"input_snapshot" jsonb NOT NULL,
	"ai_call_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_proposal_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proposal_id" uuid NOT NULL,
	"op" "change_op" NOT NULL,
	"problem_id" integer NOT NULL,
	"pattern_slug" text,
	"after_problem_id" integer,
	"reason" text NOT NULL,
	"decision" "decision" DEFAULT 'pending' NOT NULL,
	"sort_order" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recommendations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"problem_id" integer NOT NULL,
	"pattern_slug" text NOT NULL,
	"reason" text NOT NULL,
	"weakness_score" real NOT NULL,
	"batch_id" uuid NOT NULL,
	"status" "rec_status" DEFAULT 'pending' NOT NULL,
	"decided_at" timestamp with time zone,
	"suppress_until" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"company" text NOT NULL,
	"role" text NOT NULL,
	"url" text,
	"stage" "app_stage" DEFAULT 'wishlist' NOT NULL,
	"position" text NOT NULL,
	"applied_on" date,
	"next_step" text,
	"next_step_on" date,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"due_date" date,
	"position" text NOT NULL,
	"done_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "papers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"arxiv_id" text,
	"url" text,
	"topics" text[] DEFAULT '{}' NOT NULL,
	"status" "paper_status" DEFAULT 'to_read' NOT NULL,
	"priority" integer DEFAULT 2 NOT NULL,
	"sections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text,
	"takeaways" text,
	"ai_summary" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"milestone_id" uuid,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"est_minutes" integer,
	"position" text NOT NULL,
	"done_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"goal" text,
	"repo_url" text,
	"status" "project_status" DEFAULT 'planning' NOT NULL,
	"target_date" date,
	"position" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"plan_date" date NOT NULL,
	"available_minutes" integer NOT NULL,
	"generated_at" timestamp with time zone,
	"generator_version" integer DEFAULT 1 NOT NULL,
	"reflection" text,
	"mood" integer
);
--> statement-breakpoint
CREATE TABLE "task_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"daily_plan_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "task_kind" NOT NULL,
	"problem_id" integer,
	"paper_id" uuid,
	"project_task_id" uuid,
	"application_id" uuid,
	"list_id" uuid,
	"dedupe_key" text NOT NULL,
	"title" text NOT NULL,
	"sub_goal" text,
	"est_minutes" integer NOT NULL,
	"group_label" text,
	"position" text NOT NULL,
	"status" "task_status" DEFAULT 'todo' NOT NULL,
	"source" "task_source" NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"carry_count" integer DEFAULT 0 NOT NULL,
	"origin_date" date NOT NULL,
	"carried_from_id" uuid,
	"completed_at" timestamp with time zone,
	"writeback" jsonb,
	CONSTRAINT "task_ref_ck" CHECK (("task_items"."kind" IN ('problem', 'review') AND "task_items"."problem_id" IS NOT NULL)
        OR ("task_items"."kind" = 'paper' AND "task_items"."paper_id" IS NOT NULL)
        OR ("task_items"."kind" = 'project_task' AND "task_items"."project_task_id" IS NOT NULL)
        OR ("task_items"."kind" = 'application' AND "task_items"."application_id" IS NOT NULL)
        OR ("task_items"."kind" = 'custom'))
);
--> statement-breakpoint
ALTER TABLE "preset_list_items" ADD CONSTRAINT "preset_list_items_preset_key_preset_lists_key_fk" FOREIGN KEY ("preset_key") REFERENCES "public"."preset_lists"("key") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preset_list_items" ADD CONSTRAINT "preset_list_items_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preset_list_items" ADD CONSTRAINT "preset_list_items_pattern_slug_patterns_slug_fk" FOREIGN KEY ("pattern_slug") REFERENCES "public"."patterns"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problems" ADD CONSTRAINT "problems_pattern_slug_patterns_slug_fk" FOREIGN KEY ("pattern_slug") REFERENCES "public"."patterns"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_items" ADD CONSTRAINT "list_items_list_id_problem_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."problem_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_items" ADD CONSTRAINT "list_items_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_items" ADD CONSTRAINT "list_items_pattern_slug_patterns_slug_fk" FOREIGN KEY ("pattern_slug") REFERENCES "public"."patterns"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_lists" ADD CONSTRAINT "problem_lists_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_lists" ADD CONSTRAINT "problem_lists_preset_key_preset_lists_key_fk" FOREIGN KEY ("preset_key") REFERENCES "public"."preset_lists"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_problems" ADD CONSTRAINT "user_problems_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_problems" ADD CONSTRAINT "user_problems_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_log_tags" ADD CONSTRAINT "practice_log_tags_log_id_practice_logs_id_fk" FOREIGN KEY ("log_id") REFERENCES "public"."practice_logs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_log_tags" ADD CONSTRAINT "practice_log_tags_pattern_slug_patterns_slug_fk" FOREIGN KEY ("pattern_slug") REFERENCES "public"."patterns"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_logs" ADD CONSTRAINT "practice_logs_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_logs" ADD CONSTRAINT "practice_logs_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_logs" ADD CONSTRAINT "practice_logs_list_id_problem_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."problem_lists"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_schedules" ADD CONSTRAINT "review_schedules_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_schedules" ADD CONSTRAINT "review_schedules_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_list_proposals" ADD CONSTRAINT "ai_list_proposals_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_list_proposals" ADD CONSTRAINT "ai_list_proposals_list_id_problem_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."problem_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_list_proposals" ADD CONSTRAINT "ai_list_proposals_ai_call_id_ai_calls_id_fk" FOREIGN KEY ("ai_call_id") REFERENCES "public"."ai_calls"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_proposal_changes" ADD CONSTRAINT "ai_proposal_changes_proposal_id_ai_list_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."ai_list_proposals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_proposal_changes" ADD CONSTRAINT "ai_proposal_changes_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "papers" ADD CONSTRAINT "papers_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_tasks" ADD CONSTRAINT "project_tasks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_tasks" ADD CONSTRAINT "project_tasks_milestone_id_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."milestones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_plans" ADD CONSTRAINT "daily_plans_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_items" ADD CONSTRAINT "task_items_daily_plan_id_daily_plans_id_fk" FOREIGN KEY ("daily_plan_id") REFERENCES "public"."daily_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_items" ADD CONSTRAINT "task_items_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_items" ADD CONSTRAINT "task_items_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_items" ADD CONSTRAINT "task_items_project_task_id_project_tasks_id_fk" FOREIGN KEY ("project_task_id") REFERENCES "public"."project_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_items" ADD CONSTRAINT "task_items_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_items" ADD CONSTRAINT "task_items_list_id_problem_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."problem_lists"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "problems_pattern_diff_idx" ON "problems" USING btree ("pattern_slug","difficulty");--> statement-breakpoint
CREATE INDEX "problems_tags_gin" ON "problems" USING gin ("topic_tags");--> statement-breakpoint
CREATE UNIQUE INDEX "list_items_list_problem_uq" ON "list_items" USING btree ("list_id","problem_id");--> statement-breakpoint
CREATE INDEX "list_items_order_idx" ON "list_items" USING btree ("list_id","position");--> statement-breakpoint
CREATE INDEX "problem_lists_user_idx" ON "problem_lists" USING btree ("user_id","is_active");--> statement-breakpoint
CREATE INDEX "user_problems_status_idx" ON "user_problems" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "plt_log_idx" ON "practice_log_tags" USING btree ("log_id");--> statement-breakpoint
CREATE INDEX "practice_logs_user_date_idx" ON "practice_logs" USING btree ("user_id","practiced_on");--> statement-breakpoint
CREATE INDEX "practice_logs_user_problem_idx" ON "practice_logs" USING btree ("user_id","problem_id");--> statement-breakpoint
CREATE INDEX "review_due_idx" ON "review_schedules" USING btree ("user_id","due_on") WHERE "review_schedules"."suspended" = false;--> statement-breakpoint
CREATE INDEX "ai_calls_user_day_idx" ON "ai_calls" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "proposal_user_idx" ON "ai_list_proposals" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "change_uq" ON "ai_proposal_changes" USING btree ("proposal_id","op","problem_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rec_pending_uq" ON "recommendations" USING btree ("user_id","problem_id") WHERE "recommendations"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "rec_user_status_idx" ON "recommendations" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "apps_next_step_idx" ON "applications" USING btree ("user_id","next_step_on");--> statement-breakpoint
CREATE UNIQUE INDEX "papers_arxiv_uq" ON "papers" USING btree ("user_id","arxiv_id") WHERE "papers"."arxiv_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "ptasks_project_idx" ON "project_tasks" USING btree ("project_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "daily_plans_user_date_uq" ON "daily_plans" USING btree ("user_id","plan_date");--> statement-breakpoint
CREATE UNIQUE INDEX "task_items_dedupe_uq" ON "task_items" USING btree ("daily_plan_id","dedupe_key");--> statement-breakpoint
CREATE INDEX "task_items_plan_order_idx" ON "task_items" USING btree ("daily_plan_id","position");