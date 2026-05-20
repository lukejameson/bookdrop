CREATE TABLE IF NOT EXISTS "books" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"filename" text NOT NULL,
	"stored_path" text NOT NULL,
	"format" text,
	"size" bigint,
	"source" text NOT NULL,
	"source_url" text,
	"title" text,
	"author" text,
	"description" text,
	"cover_url" text,
	"isbn" text,
	"metadata_status" text DEFAULT 'pending' NOT NULL,
	"uploaded_at" timestamp DEFAULT now() NOT NULL,
	"last_accessed_at" timestamp
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_books_title" ON "books" USING btree ("title");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_books_author" ON "books" USING btree ("author");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_books_uploaded_at" ON "books" USING btree ("uploaded_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_books_metadata_status" ON "books" USING btree ("metadata_status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_sessions_expires_at" ON "sessions" USING btree ("expires_at");