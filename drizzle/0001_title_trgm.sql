CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE INDEX "problems_title_trgm" ON "problems" USING gin ("title" gin_trgm_ops);
