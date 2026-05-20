CREATE TABLE `books` (
	`id` text PRIMARY KEY NOT NULL,
	`filename` text NOT NULL,
	`stored_path` text NOT NULL,
	`format` text,
	`size` integer,
	`source` text NOT NULL,
	`source_url` text,
	`title` text,
	`author` text,
	`description` text,
	`cover_url` text,
	`isbn` text,
	`metadata_status` text DEFAULT 'pending' NOT NULL,
	`uploaded_at` text NOT NULL,
	`last_accessed_at` text
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_books_title` ON `books` (`title`);--> statement-breakpoint
CREATE INDEX `idx_books_author` ON `books` (`author`);--> statement-breakpoint
CREATE INDEX `idx_books_uploaded_at` ON `books` (`uploaded_at`);--> statement-breakpoint
CREATE INDEX `idx_books_metadata_status` ON `books` (`metadata_status`);--> statement-breakpoint
CREATE INDEX `idx_sessions_expires_at` ON `sessions` (`expires_at`);