import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq, or, isNotNull, and } from 'drizzle-orm';
import * as schema from '../src/lib/server/db/schema.js';

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
	console.error('DATABASE_URL must be set');
	process.exit(1);
}

const pool = new Pool({ connectionString: DATABASE_URL });
const db = drizzle(pool, { schema });

function parseAuthors(authorString: string | null): string[] {
	if (!authorString) return [];
	const parts = authorString
		.replace(/\s+and\s+/gi, ',')
		.replace(/\s*&\s*/g, ',')
		.replace(/\s*;\s*/g, ',')
		.replace(/\s*\/\s*/g, ',')
		.split(',');

	const seen = new Set<string>();
	const results: string[] = [];

	for (const part of parts) {
		const name = part.trim().replace(/\s+/g, ' ');
		if (name.length > 1 && !seen.has(name.toLowerCase())) {
			seen.add(name.toLowerCase());
			results.push(name);
		}
	}

	return results;
}

function classifyIsbn(isbn: string | null): { isbn10?: string; isbn13?: string } {
	if (!isbn) return {};
	const clean = isbn.replace(/-/g, '');
	if (/^\d{9}[\dXx]$/.test(clean)) return { isbn10: clean };
	if (/^\d{13}$/.test(clean)) return { isbn13: clean };
	// Fallback: guess by length
	if (clean.length === 10) return { isbn10: clean };
	if (clean.length === 13) return { isbn13: clean };
	return {};
}

async function migrate() {
	console.log('Starting metadata migration...\n');

	const booksWithMeta = await db
		.select()
		.from(schema.books)
		.where(
			or(
				isNotNull(schema.books.title),
				isNotNull(schema.books.author),
				isNotNull(schema.books.description),
				isNotNull(schema.books.isbn),
				isNotNull(schema.books.coverUrl)
			)
		);

	console.log(`Found ${booksWithMeta.length} books with metadata to migrate\n`);

	let migrated = 0;
	let authorsCreated = 0;
	let authorsLinked = 0;
	let coversCreated = 0;
	let provenanceCreated = 0;
	let skipped = 0;

	// Cache: normalized author name → author id
	const authorCache = new Map<string, string>();

	for (const book of booksWithMeta) {
		// Check if this book already has normalized metadata
		const existingMeta = await db
			.select({ id: schema.bookMetadata.id })
			.from(schema.bookMetadata)
			.where(eq(schema.bookMetadata.bookId, book.id))
			.limit(1);

		if (existingMeta[0]) {
			console.log(`  SKIP ${book.id.slice(0, 8)}… — already migrated`);
			skipped++;
			continue;
		}

		await db.transaction(async (tx) => {
			// 1. Book metadata
			const { isbn10, isbn13 } = classifyIsbn(book.isbn);
			await tx.insert(schema.bookMetadata).values({
				bookId: book.id,
				title: book.title,
				description: book.description,
				isbn10,
				isbn13
			});

			// 2. Authors
			const authorNames = parseAuthors(book.author);
			for (let i = 0; i < authorNames.length; i++) {
				const name = authorNames[i];
				const normalized = name.toLowerCase();

				let authorId = authorCache.get(normalized);
				if (!authorId) {
					const existing = await tx
						.select({ id: schema.authors.id })
						.from(schema.authors)
						.where(eq(schema.authors.name, name))
						.limit(1);

					if (existing[0]) {
						authorId = existing[0].id;
					} else {
						const [created] = await tx
							.insert(schema.authors)
							.values({ name })
							.returning({ id: schema.authors.id });
						authorId = created.id;
						authorsCreated++;
					}
					authorCache.set(normalized, authorId);
				}

				await tx
					.insert(schema.bookAuthors)
					.values({ bookId: book.id, authorId, position: i })
					.onConflictDoNothing();
				authorsLinked++;
			}

			// 3. Cover
			if (book.coverUrl) {
				const existingCover = await tx
					.select({ id: schema.covers.id })
					.from(schema.covers)
					.where(
						and(eq(schema.covers.bookId, book.id), eq(schema.covers.isPrimary, true))
					)
					.limit(1);

				if (!existingCover[0]) {
					await tx.insert(schema.covers).values({
						bookId: book.id,
						url: book.coverUrl,
						source: 'legacy',
						isPrimary: true
					});
					coversCreated++;
				}
			}

			// 4. Provenance
			const provenanceFields: Array<{ field: string; value: string | null }> = [
				{ field: 'title', value: book.title },
				{ field: 'author', value: book.author },
				{ field: 'description', value: book.description },
				{ field: 'isbn', value: book.isbn },
				{ field: 'cover', value: book.coverUrl }
			];

			for (const { field, value } of provenanceFields) {
				if (value) {
					await tx
						.insert(schema.metadataProvenance)
						.values({
							bookId: book.id,
							fieldName: field,
							source: 'legacy',
							valueSnapshot: value.slice(0, 2000),
							confidence: 30
						})
						.onConflictDoNothing();
					provenanceCreated++;
				}
			}
		});

		migrated++;
		console.log(`  MIGRATED ${book.id.slice(0, 8)}… — "${book.title?.slice(0, 40) ?? book.filename}"`);
	}

	console.log(`\nMigration complete:`);
	console.log(`  Books migrated:   ${migrated}`);
	console.log(`  Skipped (done):   ${skipped}`);
	console.log(`  Authors created:  ${authorsCreated}`);
	console.log(`  Authors linked:   ${authorsLinked}`);
	console.log(`  Covers created:   ${coversCreated}`);
	console.log(`  Provenance rows:  ${provenanceCreated}`);
}

migrate()
	.catch((err) => {
		console.error('\nMigration failed:', err);
		process.exit(1);
	})
	.finally(() => pool.end());
