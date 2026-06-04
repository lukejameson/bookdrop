CREATE TABLE IF NOT EXISTS "download_queue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"isbn" text NOT NULL,
	"title" text,
	"author" text,
	"cover_url" text,
	"description" text,
	"selected_format" text,
	"md5" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"error" text,
	"book_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_download_queue_isbn" ON "download_queue" USING btree ("isbn");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_download_queue_status" ON "download_queue" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_download_queue_created_at" ON "download_queue" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_download_queue_book_id" ON "download_queue" USING btree ("book_id");