import {
	pgTable,
	text,
	bigint,
	timestamp,
	uuid,
	index,
	integer,
	boolean,
	uniqueIndex,
	primaryKey
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// ───────────────────────────────────────────────────────────────
// Existing core tables (old metadata columns kept for migration)
// ───────────────────────────────────────────────────────────────

export const books = pgTable(
	'books',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		filename: text('filename').notNull(),
		storedPath: text('stored_path').notNull(),
		format: text('format'),
		size: bigint('size', { mode: 'number' }),
		source: text('source', { enum: ['upload', 'url', 'scan', 'discovery'] }).notNull(),
		sourceUrl: text('source_url'),
		// Legacy metadata columns — will be dropped in Phase 6 after migration
		title: text('title'),
		author: text('author'),
		description: text('description'),
		coverUrl: text('cover_url'),
		isbn: text('isbn'),
		// ──
		fileHash: text('file_hash'),
		duplicateOf: uuid('duplicate_of'),
		metadataStatus: text('metadata_status', { enum: ['pending', 'enriched', 'failed'] })
			.notNull()
			.default('pending'),
		uploadedAt: timestamp('uploaded_at').notNull().defaultNow(),
		lastAccessedAt: timestamp('last_accessed_at')
	},
	(table) => ({
		titleIdx: index('idx_books_title').on(table.title),
		authorIdx: index('idx_books_author').on(table.author),
		uploadedAtIdx: index('idx_books_uploaded_at').on(table.uploadedAt),
		metadataStatusIdx: index('idx_books_metadata_status').on(table.metadataStatus)
	})
);

export const downloadQueue = pgTable(
	'download_queue',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		isbn: text('isbn').notNull(),
		title: text('title'),
		author: text('author'),
		coverUrl: text('cover_url'),
		description: text('description'),
		selectedFormat: text('selected_format'),
		md5: text('md5').notNull(),
		status: text('status', {
			enum: ['pending', 'downloading', 'completed', 'failed', 'quota_exceeded', 'cancelled']
		})
			.notNull()
			.default('pending'),
		progress: integer('progress').notNull().default(0),
		error: text('error'),
		bookId: uuid('book_id'),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		completedAt: timestamp('completed_at')
	},
	(table) => ({
		isbnIdx: index('idx_download_queue_isbn').on(table.isbn),
		statusIdx: index('idx_download_queue_status').on(table.status),
		createdAtIdx: index('idx_download_queue_created_at').on(table.createdAt),
		bookIdIdx: index('idx_download_queue_book_id').on(table.bookId)
	})
);

export const sessions = pgTable(
	'sessions',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		username: text('username').notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		expiresAt: timestamp('expires_at').notNull()
	},
	(table) => ({
		expiresAtIdx: index('idx_sessions_expires_at').on(table.expiresAt)
	})
);

// ───────────────────────────────────────────────────────────────
// Normalized metadata entities
// ───────────────────────────────────────────────────────────────

export const authors = pgTable(
	'authors',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: text('name').notNull(),
		sortName: text('sort_name'),
		bio: text('bio'),
		photoUrl: text('photo_url'),
		openlibraryKey: text('openlibrary_key'),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(table) => ({
		nameIdx: index('idx_authors_name').on(table.name),
		olKeyIdx: uniqueIndex('idx_authors_ol_key').on(table.openlibraryKey)
	})
);

export const bookAuthors = pgTable(
	'book_authors',
	{
		bookId: uuid('book_id')
			.notNull()
			.references(() => books.id, { onDelete: 'cascade' }),
		authorId: uuid('author_id')
			.notNull()
			.references(() => authors.id, { onDelete: 'cascade' }),
		role: text('role', {
			enum: ['author', 'editor', 'translator', 'illustrator', 'contributor']
		})
			.notNull()
			.default('author'),
		position: integer('position').notNull().default(0)
	},
	(table) => ({
		pk: primaryKey({ columns: [table.bookId, table.authorId] }),
		bookIdx: index('idx_book_authors_book').on(table.bookId),
		authorIdx: index('idx_book_authors_author').on(table.authorId)
	})
);

export const series = pgTable(
	'series',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: text('name').notNull(),
		description: text('description'),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(table) => ({
		nameIdx: index('idx_series_name').on(table.name)
	})
);

export const bookSeries = pgTable(
	'book_series',
	{
		bookId: uuid('book_id')
			.notNull()
			.references(() => books.id, { onDelete: 'cascade' }),
		seriesId: uuid('series_id')
			.notNull()
			.references(() => series.id, { onDelete: 'cascade' }),
		position: integer('position')
	},
	(table) => ({
		pk: primaryKey({ columns: [table.bookId, table.seriesId] }),
		bookIdx: index('idx_book_series_book').on(table.bookId),
		seriesIdx: index('idx_book_series_series').on(table.seriesId)
	})
);

export const subjects = pgTable(
	'subjects',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: text('name').notNull().unique(),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(table) => ({
		nameIdx: index('idx_subjects_name').on(table.name)
	})
);

export const bookSubjects = pgTable(
	'book_subjects',
	{
		bookId: uuid('book_id')
			.notNull()
			.references(() => books.id, { onDelete: 'cascade' }),
		subjectId: uuid('subject_id')
			.notNull()
			.references(() => subjects.id, { onDelete: 'cascade' })
	},
	(table) => ({
		pk: primaryKey({ columns: [table.bookId, table.subjectId] }),
		bookIdx: index('idx_book_subjects_book').on(table.bookId),
		subjectIdx: index('idx_book_subjects_subject').on(table.subjectId)
	})
);

export const publishers = pgTable('publishers', {
	id: uuid('id').primaryKey().defaultRandom(),
	name: text('name').notNull().unique(),
	createdAt: timestamp('created_at').notNull().defaultNow()
});

export const bookMetadata = pgTable(
	'book_metadata',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		bookId: uuid('book_id')
			.notNull()
			.references(() => books.id, { onDelete: 'cascade' })
			.unique(),
		title: text('title'),
		subtitle: text('subtitle'),
		description: text('description'),
		language: text('language'),
		pageCount: integer('page_count'),
		publishDate: text('publish_date'),
		publisherId: uuid('publisher_id').references(() => publishers.id),
		isbn10: text('isbn10'),
		isbn13: text('isbn13'),
		openlibraryKey: text('openlibrary_key'),
		// ── Discovery pivot fields ──
		binding: text('binding'),
		edition: text('edition'),
		msrp: text('msrp'),
		deweyDecimal: text('dewey_decimal'),
		dimensions: text('dimensions'),
		rating: integer('rating'),
		ratingsCount: integer('ratings_count'),
		excerpt: text('excerpt'),
		lastFetchedAt: timestamp('last_fetched_at'),
		// ──
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => ({
		bookIdx: index('idx_book_metadata_book').on(table.bookId),
		isbn10Idx: index('idx_book_metadata_isbn10').on(table.isbn10),
		isbn13Idx: index('idx_book_metadata_isbn13').on(table.isbn13),
		olKeyIdx: index('idx_book_metadata_ol_key').on(table.openlibraryKey)
	})
);

// ───────────────────────────────────────────────────────────────
// External metadata cache (ISBNdb + Google Books + OpenLibrary)
// Permanent storage with merge-on-rediscovery semantics
// ───────────────────────────────────────────────────────────────

export const externalBookMetadata = pgTable(
	'external_book_metadata',
	{
		isbn13: text('isbn13').primaryKey(),
		title: text('title'),
		titleLong: text('title_long'),
		subtitle: text('subtitle'),
		isbn10: text('isbn10'),
		authors: text('authors').array(),
		publisher: text('publisher'),
		language: text('language'),
		datePublished: text('date_published'),
		edition: text('edition'),
		binding: text('binding'),
		pages: integer('pages'),
		dimensions: text('dimensions'),
		deweyDecimal: text('dewey_decimal'),
		overview: text('overview'),
		synopsis: text('synopsis'),
		excerpt: text('excerpt'),
		msrp: text('msrp'),
		subjects: text('subjects').array(),
		image: text('image'),
		rating: integer('rating'),
		ratingsCount: integer('ratings_count'),
		googleDescription: text('google_description'),
		openlibraryKey: text('openlibrary_key'),
		// Source tracking
		sources: text('sources', {
			enum: ['isbndb', 'google_books', 'openlibrary', 'merged']
		}).array(),
		firstCachedAt: timestamp('first_cached_at').notNull().defaultNow(),
		lastFetchedAt: timestamp('last_fetched_at').notNull().defaultNow(),
		fetchCount: integer('fetch_count').notNull().default(1)
	},
	(table) => ({
		isbn10Idx: index('idx_ext_meta_isbn10').on(table.isbn10),
		isbn13Idx: index('idx_ext_meta_isbn13').on(table.isbn13),
		authorIdx: index('idx_ext_meta_authors').on(table.authors),
		subjectIdx: index('idx_ext_meta_subjects').on(table.subjects),
		publisherIdx: index('idx_ext_meta_publisher').on(table.publisher),
		bindingIdx: index('idx_ext_meta_binding').on(table.binding),
		lastFetchedIdx: index('idx_ext_meta_last_fetched').on(table.lastFetchedAt)
	})
);

export const externalBookEditions = pgTable(
	'external_book_editions',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		parentIsbn13: text('parent_isbn13')
			.notNull()
			.references(() => externalBookMetadata.isbn13, { onDelete: 'cascade' }),
		isbn13: text('isbn13').notNull(),
		binding: text('binding'),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(table) => ({
		parentIdx: index('idx_ext_editions_parent').on(table.parentIsbn13),
		isbnIdx: index('idx_ext_editions_isbn').on(table.isbn13)
	})
);

export const externalBookPrices = pgTable(
	'external_book_prices',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		isbn13: text('isbn13')
			.notNull()
			.references(() => externalBookMetadata.isbn13, { onDelete: 'cascade' }),
		merchant: text('merchant').notNull(),
		condition: text('condition'),
		price: text('price').notNull(),
		shipping: text('shipping'),
		total: text('total').notNull(),
		link: text('link').notNull(),
		fetchedAt: timestamp('fetched_at').notNull().defaultNow()
	},
	(table) => ({
		isbnIdx: index('idx_ext_prices_isbn').on(table.isbn13),
		fetchedAtIdx: index('idx_ext_prices_fetched').on(table.fetchedAt)
	})
);

export const metadataProvenance = pgTable(
	'metadata_provenance',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		bookId: uuid('book_id')
			.notNull()
			.references(() => books.id, { onDelete: 'cascade' }),
		fieldName: text('field_name').notNull(),
		source: text('source', {
			enum: ['embedded', 'openlibrary', 'google_books', 'isbndb', 'user_edit', 'legacy', 'discovery', 'unknown']
		}).notNull(),
		sourceUrl: text('source_url'),
		confidence: integer('confidence').default(50),
		valueSnapshot: text('value_snapshot'),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => ({
		bookFieldIdx: uniqueIndex('idx_provenance_book_field').on(table.bookId, table.fieldName),
		bookIdx: index('idx_provenance_book').on(table.bookId)
	})
);

export const covers = pgTable(
	'covers',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		bookId: uuid('book_id')
			.notNull()
			.references(() => books.id, { onDelete: 'cascade' }),
		url: text('url').notNull(),
		source: text('source', {
			enum: ['openlibrary', 'user_upload', 'embedded', 'discovery', 'legacy', 'google_books', 'isbndb', 'user_edit', 'unknown']
		}).notNull(),
		coverType: text('cover_type', {
			enum: ['front', 'back', 'spine', 'other']
		})
			.notNull()
			.default('front'),
		isPrimary: boolean('is_primary').notNull().default(false),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(table) => ({
		bookIdx: index('idx_covers_book').on(table.bookId),
		primaryIdx: index('idx_covers_primary').on(table.bookId, table.isPrimary)
	})
);

// ───────────────────────────────────────────────────────────────
// Drizzle relations
// ───────────────────────────────────────────────────────────────

export const booksRelations = relations(books, ({ many, one }) => ({
	authors: many(bookAuthors),
	series: many(bookSeries),
	subjects: many(bookSubjects),
	metadata: one(bookMetadata, {
		fields: [books.id],
		references: [bookMetadata.bookId]
	}),
	covers: many(covers),
	provenance: many(metadataProvenance)
}));

export const authorsRelations = relations(authors, ({ many }) => ({
	books: many(bookAuthors)
}));

export const bookAuthorsRelations = relations(bookAuthors, ({ one }) => ({
	book: one(books, {
		fields: [bookAuthors.bookId],
		references: [books.id]
	}),
	author: one(authors, {
		fields: [bookAuthors.authorId],
		references: [authors.id]
	})
}));

export const seriesRelations = relations(series, ({ many }) => ({
	books: many(bookSeries)
}));

export const bookSeriesRelations = relations(bookSeries, ({ one }) => ({
	book: one(books, {
		fields: [bookSeries.bookId],
		references: [books.id]
	}),
	series: one(series, {
		fields: [bookSeries.seriesId],
		references: [series.id]
	})
}));

export const subjectsRelations = relations(subjects, ({ many }) => ({
	books: many(bookSubjects)
}));

export const bookSubjectsRelations = relations(bookSubjects, ({ one }) => ({
	book: one(books, {
		fields: [bookSubjects.bookId],
		references: [books.id]
	}),
	subject: one(subjects, {
		fields: [bookSubjects.subjectId],
		references: [subjects.id]
	})
}));

export const publishersRelations = relations(publishers, ({ many }) => ({
	books: many(bookMetadata)
}));

export const bookMetadataRelations = relations(bookMetadata, ({ one }) => ({
	book: one(books, {
		fields: [bookMetadata.bookId],
		references: [books.id]
	}),
	publisher: one(publishers, {
		fields: [bookMetadata.publisherId],
		references: [publishers.id]
	})
}));

export const coversRelations = relations(covers, ({ one }) => ({
	book: one(books, {
		fields: [covers.bookId],
		references: [books.id]
	})
}));

export const metadataProvenanceRelations = relations(metadataProvenance, ({ one }) => ({
	book: one(books, {
		fields: [metadataProvenance.bookId],
		references: [books.id]
	})
}));

// ───────────────────────────────────────────────────────────────
// LLM-curated recommendations cache
// Stores ranked book lists per section type with model + seed
// ───────────────────────────────────────────────────────────────

export const llmRecommendations = pgTable(
	'llm_recommendations',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		sectionType: text('section_type', {
			enum: ['top_authors', 'top_subjects', 'series_continuations', 'top_publishers', 'generic']
		})
			.notNull()
			.default('generic'),
		model: text('model').notNull(),
		seed: integer('seed').notNull().default(0),
		data: text('data').notNull(), // JSON array of { isbn13, title, author, reason, coverUrl? }
		createdAt: timestamp('created_at').notNull().defaultNow(),
		expiresAt: timestamp('expires_at').notNull()
	},
	(table) => ({
		sectionModelSeedIdx: uniqueIndex('idx_llm_rec_section_model_seed').on(
			table.sectionType,
			table.model,
			table.seed
		),
		expiresAtIdx: index('idx_llm_rec_expires_at').on(table.expiresAt)
	})
);

export const externalBookMetadataRelations = relations(externalBookMetadata, ({ many }) => ({
	editions: many(externalBookEditions),
	prices: many(externalBookPrices)
}));

export const externalBookEditionsRelations = relations(externalBookEditions, ({ one }) => ({
	parent: one(externalBookMetadata, {
		fields: [externalBookEditions.parentIsbn13],
		references: [externalBookMetadata.isbn13]
	})
}));

export const externalBookPricesRelations = relations(externalBookPrices, ({ one }) => ({
	book: one(externalBookMetadata, {
		fields: [externalBookPrices.isbn13],
		references: [externalBookMetadata.isbn13]
	})
}));
