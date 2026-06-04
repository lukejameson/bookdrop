CREATE TABLE IF NOT EXISTS "external_book_editions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parent_isbn13" text NOT NULL,
	"isbn13" text NOT NULL,
	"binding" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "external_book_metadata" (
	"isbn13" text PRIMARY KEY NOT NULL,
	"title" text,
	"title_long" text,
	"subtitle" text,
	"isbn10" text,
	"authors" text[],
	"publisher" text,
	"language" text,
	"date_published" text,
	"edition" text,
	"binding" text,
	"pages" integer,
	"dimensions" text,
	"dewey_decimal" text,
	"overview" text,
	"synopsis" text,
	"excerpt" text,
	"msrp" text,
	"subjects" text[],
	"image" text,
	"rating" integer,
	"ratings_count" integer,
	"google_description" text,
	"openlibrary_key" text,
	"sources" text[],
	"first_cached_at" timestamp DEFAULT now() NOT NULL,
	"last_fetched_at" timestamp DEFAULT now() NOT NULL,
	"fetch_count" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "external_book_prices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"isbn13" text NOT NULL,
	"merchant" text NOT NULL,
	"condition" text,
	"price" text NOT NULL,
	"shipping" text,
	"total" text NOT NULL,
	"link" text NOT NULL,
	"fetched_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "subjects" DROP CONSTRAINT "subjects_parent_id_subjects_id_fk";
--> statement-breakpoint
ALTER TABLE "book_metadata" ADD COLUMN "binding" text;--> statement-breakpoint
ALTER TABLE "book_metadata" ADD COLUMN "edition" text;--> statement-breakpoint
ALTER TABLE "book_metadata" ADD COLUMN "msrp" text;--> statement-breakpoint
ALTER TABLE "book_metadata" ADD COLUMN "dewey_decimal" text;--> statement-breakpoint
ALTER TABLE "book_metadata" ADD COLUMN "dimensions" text;--> statement-breakpoint
ALTER TABLE "book_metadata" ADD COLUMN "rating" integer;--> statement-breakpoint
ALTER TABLE "book_metadata" ADD COLUMN "ratings_count" integer;--> statement-breakpoint
ALTER TABLE "book_metadata" ADD COLUMN "excerpt" text;--> statement-breakpoint
ALTER TABLE "book_metadata" ADD COLUMN "last_fetched_at" timestamp;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "external_book_editions" ADD CONSTRAINT "external_book_editions_parent_isbn13_external_book_metadata_isbn13_fk" FOREIGN KEY ("parent_isbn13") REFERENCES "public"."external_book_metadata"("isbn13") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "external_book_prices" ADD CONSTRAINT "external_book_prices_isbn13_external_book_metadata_isbn13_fk" FOREIGN KEY ("isbn13") REFERENCES "public"."external_book_metadata"("isbn13") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ext_editions_parent" ON "external_book_editions" USING btree ("parent_isbn13");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ext_editions_isbn" ON "external_book_editions" USING btree ("isbn13");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ext_meta_isbn10" ON "external_book_metadata" USING btree ("isbn10");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ext_meta_isbn13" ON "external_book_metadata" USING btree ("isbn13");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ext_meta_authors" ON "external_book_metadata" USING btree ("authors");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ext_meta_subjects" ON "external_book_metadata" USING btree ("subjects");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ext_meta_publisher" ON "external_book_metadata" USING btree ("publisher");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ext_meta_binding" ON "external_book_metadata" USING btree ("binding");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ext_meta_last_fetched" ON "external_book_metadata" USING btree ("last_fetched_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ext_prices_isbn" ON "external_book_prices" USING btree ("isbn13");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_ext_prices_fetched" ON "external_book_prices" USING btree ("fetched_at");--> statement-breakpoint
ALTER TABLE "subjects" DROP COLUMN IF EXISTS "parent_id";