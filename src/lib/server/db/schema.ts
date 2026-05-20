import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const books = sqliteTable('books', {
  id: text('id').primaryKey(),
  filename: text('filename').notNull(),
  storedPath: text('stored_path').notNull(),
  format: text('format'),
  size: integer('size'),
  source: text('source', { enum: ['upload', 'url'] }).notNull(),
  sourceUrl: text('source_url'),
  title: text('title'),
  author: text('author'),
  description: text('description'),
  coverUrl: text('cover_url'),
  isbn: text('isbn'),
  metadataStatus: text('metadata_status', { enum: ['pending', 'enriched', 'failed'] }).notNull().default('pending'),
  uploadedAt: text('uploaded_at').notNull(),
  lastAccessedAt: text('last_accessed_at'),
}, (table) => ({
  titleIdx: index('idx_books_title').on(table.title),
  authorIdx: index('idx_books_author').on(table.author),
  uploadedAtIdx: index('idx_books_uploaded_at').on(table.uploadedAt),
  metadataStatusIdx: index('idx_books_metadata_status').on(table.metadataStatus),
}));

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  username: text('username').notNull(),
  createdAt: text('created_at').notNull(),
  expiresAt: text('expires_at').notNull(),
}, (table) => ({
  expiresAtIdx: index('idx_sessions_expires_at').on(table.expiresAt),
}));
