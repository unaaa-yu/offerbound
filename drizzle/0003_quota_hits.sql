CREATE TABLE "quota_hits" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	CONSTRAINT "quota_hits_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "quota_hits" ADD CONSTRAINT "quota_hits_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;