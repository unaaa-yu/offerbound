CREATE TABLE "error_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "practice_log_tags" DROP CONSTRAINT "tag_layer_ck";--> statement-breakpoint
ALTER TABLE "practice_log_tags" ADD COLUMN "error_tag_id" uuid;--> statement-breakpoint
ALTER TABLE "error_tags" ADD CONSTRAINT "error_tags_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "error_tags_user_label_uq" ON "error_tags" USING btree ("user_id",lower("label"));--> statement-breakpoint
ALTER TABLE "practice_log_tags" ADD CONSTRAINT "practice_log_tags_error_tag_id_error_tags_id_fk" FOREIGN KEY ("error_tag_id") REFERENCES "public"."error_tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_log_tags" ADD CONSTRAINT "tag_layer_ck" CHECK (("practice_log_tags"."layer" = 'pattern' AND "practice_log_tags"."pattern_slug" IS NOT NULL AND "practice_log_tags"."error_type" IS NULL AND "practice_log_tags"."error_tag_id" IS NULL)
        OR ("practice_log_tags"."layer" = 'error' AND "practice_log_tags"."pattern_slug" IS NULL AND num_nonnulls("practice_log_tags"."error_type", "practice_log_tags"."error_tag_id") = 1));