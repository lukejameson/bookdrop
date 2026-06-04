CREATE TABLE IF NOT EXISTS "llm_recommendations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"section_type" text DEFAULT 'generic' NOT NULL,
	"model" text NOT NULL,
	"seed" integer DEFAULT 0 NOT NULL,
	"data" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_llm_rec_section_model_seed" ON "llm_recommendations" USING btree ("section_type","model","seed");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_llm_rec_expires_at" ON "llm_recommendations" USING btree ("expires_at");