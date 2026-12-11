CREATE TABLE "pets" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"name" text DEFAULT 'Tuanzi' NOT NULL,
	"fullness" integer NOT NULL,
	"fullness_on" date NOT NULL,
	"xp_converted" integer DEFAULT 0 NOT NULL,
	"coins_spent" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pets" ADD CONSTRAINT "pets_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;