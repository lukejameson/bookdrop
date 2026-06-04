ALTER TABLE "books" ADD COLUMN "file_hash" text;--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "duplicate_of" uuid;