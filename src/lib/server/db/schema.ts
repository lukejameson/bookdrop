import { pgTable, text, bigint, timestamp, uuid, index } from 'drizzle-orm/pg-core';

export const books = pgTable('books', {
  id: uuid('id').primaryKey().defaultRandom(),
  filename: text('filename').notNull(),
  storedPath: text('stored_path').notNull(),
  format: text('format'),
  size: bigint('size', { mode: 'number' }),
  source: text('source', { enum: ['upload', 'url'] }).notNull(),
  sourceUrl: text('source_url'),
  title: text('title'),
  author: text('author'),
  description: text('description'),
  coverUrl: text('cover_url'),
  isbn: text('isbn'),
  metadataStatus: text('metadata_status', { enum: ['pending', 'enriched', 'failed'] }).notNull().default('pending'),
  uploadedAt: timestamp('uploaded_at').notNull().defaultNow(),
  lastAccessedAt: timestamp('last_accessed_at'),
}, (table) => ({
  titleIdx: index('idx_books_title').on(table.title),
  authorIdx: index('idx_books_author').on(table.author),
  uploadedAtIdx: index('idx_books_uploaded_at').on(table.uploadedAt),
  metadataStatusIdx: index('idx_books_metadata_status').on(table.metadataStatus),
}));

export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  username: text('username').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  expiresAt: timestamp('expires_at').notNull(),
}, (table) => ({
  expiresAtIdx: index('idx_sessions_expires_at').on(table.expiresAt),
}));
