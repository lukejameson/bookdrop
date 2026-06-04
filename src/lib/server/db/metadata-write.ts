import { eq, and } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema';

export type MetadataSource = 'embedded' | 'openlibrary' | 'google_books' | 'isbndb' | 'user_edit' | 'legacy' | 'discovery' | 'unknown';

const SOURCE_CONFIDENCE: Record<MetadataSource, number> = {
	user_edit: 100,
	discovery: 80,
	isbndb: 80,
	openlibrary: 75,
	google_books: 75,
	embedded: 60,
	legacy: 30,
	unknown: 0
};

export interface AuthorInput {
	name: string;
	role?: 'author' | 'editor' | 'translator' | 'illustrator' | 'contributor';
	openlibraryKey?: string;
}

export interface NormalizedMetadata {
	title?: string | null;
	subtitle?: string | null;
	description?: string | null;
	language?: string | null;
	pageCount?: number | null;
	publishDate?: string | null;
	isbn10?: string | null;
	isbn13?: string | null;
	publisherName?: string | null;
	openlibraryKey?: string | null;
	// Discovery pivot fields
	binding?: string | null;
	edition?: string | null;
	msrp?: string | null;
	deweyDecimal?: string | null;
	dimensions?: string | null;
	rating?: number | null;
	ratingsCount?: number | null;
	excerpt?: string | null;
	lastFetchedAt?: Date | null;
}

// ───────────────────────────────────────────────────────────────
// Public API
// ───────────────────────────────────────────────────────────────

export async function writeNormalizedMetadata(
	tx: NodePgDatabase<typeof schema>,
	bookId: string,
	metadata: NormalizedMetadata,
	authors: AuthorInput[],
	coverUrl: string | null | undefined,
	source: MetadataSource,
	explicitConfidence?: number
): Promise<void> {
	const confidence = explicitConfidence ?? SOURCE_CONFIDENCE[source];

	await upsertBookMetadata(tx, bookId, metadata, source, confidence);
	await upsertBookAuthors(tx, bookId, authors, source, confidence);
	if (coverUrl) {
		await upsertCover(tx, bookId, coverUrl, source);
	}
}

export async function copyBookMetadata(
	tx: NodePgDatabase<typeof schema>,
	fromBookId: string,
	toBookId: string
): Promise<void> {
	// Copy metadata row
	const meta = await tx
		.select()
		.from(schema.bookMetadata)
		.where(eq(schema.bookMetadata.bookId, fromBookId))
		.limit(1);

	if (meta[0]) {
		const { id: _id, bookId: _bookId, createdAt: _c, updatedAt: _u, ...rest } = meta[0];
		await tx
			.insert(schema.bookMetadata)
			.values({ bookId: toBookId, ...rest })
			.onConflictDoUpdate({
				target: schema.bookMetadata.bookId,
				set: { ...rest, updatedAt: new Date() }
			});
	}

	// Copy authors
	const authorLinks = await tx
		.select()
		.from(schema.bookAuthors)
		.where(eq(schema.bookAuthors.bookId, fromBookId));

	for (const link of authorLinks) {
		await tx
			.insert(schema.bookAuthors)
			.values({
				bookId: toBookId,
				authorId: link.authorId,
				role: link.role,
				position: link.position
			})
			.onConflictDoNothing();
	}

	// Copy subjects
	const subjectLinks = await tx
		.select()
		.from(schema.bookSubjects)
		.where(eq(schema.bookSubjects.bookId, fromBookId));

	for (const link of subjectLinks) {
		await tx
			.insert(schema.bookSubjects)
			.values({ bookId: toBookId, subjectId: link.subjectId })
			.onConflictDoNothing();
	}

	// Copy primary cover
	const primaryCover = await tx
		.select()
		.from(schema.covers)
		.where(and(eq(schema.covers.bookId, fromBookId), eq(schema.covers.isPrimary, true)))
		.limit(1);

	if (primaryCover[0]) {
		await tx.insert(schema.covers).values({
			bookId: toBookId,
			url: primaryCover[0].url,
			source: primaryCover[0].source,
			coverType: primaryCover[0].coverType,
			isPrimary: true
		});
	}

	// Copy provenance
	const provenance = await tx
		.select()
		.from(schema.metadataProvenance)
		.where(eq(schema.metadataProvenance.bookId, fromBookId));

	for (const p of provenance) {
		await tx
			.insert(schema.metadataProvenance)
			.values({
				bookId: toBookId,
				fieldName: p.fieldName,
				source: p.source,
				sourceUrl: p.sourceUrl,
				confidence: p.confidence,
				valueSnapshot: p.valueSnapshot
			})
			.onConflictDoUpdate({
				target: [schema.metadataProvenance.bookId, schema.metadataProvenance.fieldName],
				set: {
					source: p.source,
					sourceUrl: p.sourceUrl,
					confidence: p.confidence,
					valueSnapshot: p.valueSnapshot,
					updatedAt: new Date()
				}
			});
	}
}

// ───────────────────────────────────────────────────────────────
// Internals
// ───────────────────────────────────────────────────────────────

async function shouldOverwrite(
	tx: NodePgDatabase<typeof schema>,
	bookId: string,
	fieldName: string,
	newConfidence: number
): Promise<boolean> {
	const existing = await tx
		.select({ confidence: schema.metadataProvenance.confidence })
		.from(schema.metadataProvenance)
		.where(
			and(
				eq(schema.metadataProvenance.bookId, bookId),
				eq(schema.metadataProvenance.fieldName, fieldName)
			)
		)
		.limit(1);

	if (!existing[0]) return true;
	const current = existing[0].confidence ?? 0;
	return newConfidence > current;
}

async function upsertBookMetadata(
	tx: NodePgDatabase<typeof schema>,
	bookId: string,
	metadata: NormalizedMetadata,
	source: MetadataSource,
	confidence: number
): Promise<void> {
	const existingRow = await tx
		.select()
		.from(schema.bookMetadata)
		.where(eq(schema.bookMetadata.bookId, bookId))
		.limit(1);

	const current = existingRow[0];

	// Determine which fields to update
	const updates: Partial<typeof schema.bookMetadata.$inferInsert> = {};
	const provenanceUpdates: Array<{
		field: string;
		value: string | number | null;
	}> = [];

	const checkField = async (fieldName: string, value: string | number | null | undefined) => {
		if (value === undefined || value === null) return;
		const ok = await shouldOverwrite(tx, bookId, fieldName, confidence);
		if (!ok) return;
		provenanceUpdates.push({ field: fieldName, value });
	};

	if (metadata.title !== undefined) {
		await checkField('title', metadata.title);
		if (provenanceUpdates.find((p) => p.field === 'title')) updates.title = metadata.title;
	}
	if (metadata.subtitle !== undefined) {
		await checkField('subtitle', metadata.subtitle);
		if (provenanceUpdates.find((p) => p.field === 'subtitle')) updates.subtitle = metadata.subtitle;
	}
	if (metadata.description !== undefined) {
		await checkField('description', metadata.description);
		if (provenanceUpdates.find((p) => p.field === 'description')) updates.description = metadata.description;
	}
	if (metadata.language !== undefined) {
		await checkField('language', metadata.language);
		if (provenanceUpdates.find((p) => p.field === 'language')) updates.language = metadata.language;
	}
	if (metadata.pageCount !== undefined) {
		await checkField('pageCount', metadata.pageCount);
		if (provenanceUpdates.find((p) => p.field === 'pageCount')) updates.pageCount = metadata.pageCount;
	}
	if (metadata.publishDate !== undefined) {
		await checkField('publishDate', metadata.publishDate);
		if (provenanceUpdates.find((p) => p.field === 'publishDate')) updates.publishDate = metadata.publishDate;
	}
	if (metadata.isbn10 !== undefined) {
		await checkField('isbn10', metadata.isbn10);
		if (provenanceUpdates.find((p) => p.field === 'isbn10')) updates.isbn10 = metadata.isbn10;
	}
	if (metadata.isbn13 !== undefined) {
		await checkField('isbn13', metadata.isbn13);
		if (provenanceUpdates.find((p) => p.field === 'isbn13')) updates.isbn13 = metadata.isbn13;
	}
	if (metadata.openlibraryKey !== undefined) {
		await checkField('openlibraryKey', metadata.openlibraryKey);
		if (provenanceUpdates.find((p) => p.field === 'openlibraryKey')) updates.openlibraryKey = metadata.openlibraryKey;
	}
	// Discovery pivot fields
	if (metadata.binding !== undefined) {
		await checkField('binding', metadata.binding);
		if (provenanceUpdates.find((p) => p.field === 'binding')) updates.binding = metadata.binding;
	}
	if (metadata.edition !== undefined) {
		await checkField('edition', metadata.edition);
		if (provenanceUpdates.find((p) => p.field === 'edition')) updates.edition = metadata.edition;
	}
	if (metadata.msrp !== undefined) {
		await checkField('msrp', metadata.msrp);
		if (provenanceUpdates.find((p) => p.field === 'msrp')) updates.msrp = metadata.msrp;
	}
	if (metadata.deweyDecimal !== undefined) {
		await checkField('deweyDecimal', metadata.deweyDecimal);
		if (provenanceUpdates.find((p) => p.field === 'deweyDecimal')) updates.deweyDecimal = metadata.deweyDecimal;
	}
	if (metadata.dimensions !== undefined) {
		await checkField('dimensions', metadata.dimensions);
		if (provenanceUpdates.find((p) => p.field === 'dimensions')) updates.dimensions = metadata.dimensions;
	}
	if (metadata.rating !== undefined) {
		await checkField('rating', metadata.rating);
		if (provenanceUpdates.find((p) => p.field === 'rating')) updates.rating = metadata.rating;
	}
	if (metadata.ratingsCount !== undefined) {
		await checkField('ratingsCount', metadata.ratingsCount);
		if (provenanceUpdates.find((p) => p.field === 'ratingsCount')) updates.ratingsCount = metadata.ratingsCount;
	}
	if (metadata.excerpt !== undefined) {
		await checkField('excerpt', metadata.excerpt);
		if (provenanceUpdates.find((p) => p.field === 'excerpt')) updates.excerpt = metadata.excerpt;
	}
	if (metadata.lastFetchedAt !== undefined) {
		updates.lastFetchedAt = metadata.lastFetchedAt;
	}

	// Publisher requires upsert into separate publishers table
	if (metadata.publisherName) {
		const ok = await shouldOverwrite(tx, bookId, 'publisher', confidence);
		if (ok) {
			const existingPub = await tx
				.select({ id: schema.publishers.id })
				.from(schema.publishers)
				.where(eq(schema.publishers.name, metadata.publisherName))
				.limit(1);

			let publisherId: string;
			if (existingPub[0]) {
				publisherId = existingPub[0].id;
			} else {
				const [created] = await tx
					.insert(schema.publishers)
					.values({ name: metadata.publisherName })
					.returning({ id: schema.publishers.id });
				publisherId = created.id;
			}

			updates.publisherId = publisherId;
			provenanceUpdates.push({ field: 'publisher', value: metadata.publisherName });
		}
	}

	if (Object.keys(updates).length === 0 && provenanceUpdates.length === 0) return;

	// Upsert book_metadata row
	if (current) {
		await tx
			.update(schema.bookMetadata)
			.set({ ...updates, updatedAt: new Date() })
			.where(eq(schema.bookMetadata.bookId, bookId));
	} else {
		await tx.insert(schema.bookMetadata).values({
			bookId,
			...updates,
			createdAt: new Date(),
			updatedAt: new Date()
		});
	}

	// Record provenance
	for (const { field, value } of provenanceUpdates) {
		await tx
			.insert(schema.metadataProvenance)
			.values({
				bookId,
				fieldName: field,
				source,
				confidence,
				valueSnapshot: String(value ?? '').slice(0, 2000),
				createdAt: new Date(),
				updatedAt: new Date()
			})
			.onConflictDoUpdate({
				target: [schema.metadataProvenance.bookId, schema.metadataProvenance.fieldName],
				set: {
					source,
					confidence,
					valueSnapshot: String(value ?? '').slice(0, 2000),
					updatedAt: new Date()
				}
			});
	}
}

async function upsertBookAuthors(
	tx: NodePgDatabase<typeof schema>,
	bookId: string,
	authors: AuthorInput[],
	source: MetadataSource,
	confidence: number
): Promise<void> {
	// Only overwrite authors if we have higher confidence than existing
	const hasExistingAuthors = await tx
		.select({ count: schema.bookAuthors.bookId })
		.from(schema.bookAuthors)
		.where(eq(schema.bookAuthors.bookId, bookId))
		.limit(1);

	if (hasExistingAuthors.length > 0) {
		const canOverwrite = await shouldOverwrite(tx, bookId, 'author', confidence);
		if (!canOverwrite) return;
	}

	// Clear existing author links for this source update
	await tx.delete(schema.bookAuthors).where(eq(schema.bookAuthors.bookId, bookId));

	for (let i = 0; i < authors.length; i++) {
		const a = authors[i];

		// Find or create author
		let authorId: string;
		const existing = await tx
			.select({ id: schema.authors.id })
			.from(schema.authors)
			.where(eq(schema.authors.name, a.name))
			.limit(1);

		if (existing[0]) {
			authorId = existing[0].id;
			// Update openlibrary key if provided and not already set
			if (a.openlibraryKey) {
				await tx
					.update(schema.authors)
					.set({ openlibraryKey: a.openlibraryKey })
					.where(eq(schema.authors.id, authorId));
			}
		} else {
			const [created] = await tx
				.insert(schema.authors)
				.values({
					name: a.name,
					openlibraryKey: a.openlibraryKey || null
				})
				.returning({ id: schema.authors.id });
			authorId = created.id;
		}

		await tx.insert(schema.bookAuthors).values({
			bookId,
			authorId,
			role: a.role || 'author',
			position: i
		});
	}

	// Record provenance for the author field as a whole
	const authorNames = authors.map((a) => a.name).join(', ');
	await tx
		.insert(schema.metadataProvenance)
		.values({
			bookId,
			fieldName: 'author',
			source,
			confidence,
			valueSnapshot: authorNames.slice(0, 2000),
			createdAt: new Date(),
			updatedAt: new Date()
		})
		.onConflictDoUpdate({
			target: [schema.metadataProvenance.bookId, schema.metadataProvenance.fieldName],
			set: {
				source,
				confidence,
				valueSnapshot: authorNames.slice(0, 2000),
				updatedAt: new Date()
			}
		});
}

async function upsertCover(
	tx: NodePgDatabase<typeof schema>,
	bookId: string,
	url: string,
	source: MetadataSource
): Promise<void> {
	// Deduplicate: skip if same URL already stored for this book
	const existing = await tx
		.select()
		.from(schema.covers)
		.where(and(eq(schema.covers.bookId, bookId), eq(schema.covers.url, url)))
		.limit(1);

	if (existing[0]) return;

	// Only one cover can be primary per book
	const primary = await tx
		.select()
		.from(schema.covers)
		.where(and(eq(schema.covers.bookId, bookId), eq(schema.covers.isPrimary, true)))
		.limit(1);

	await tx.insert(schema.covers).values({
		bookId,
		url,
		source: source,
		isPrimary: !primary[0]
	});

	// Record provenance
	await tx
		.insert(schema.metadataProvenance)
		.values({
			bookId,
			fieldName: 'cover',
			source,
			confidence: SOURCE_CONFIDENCE[source],
			valueSnapshot: url.slice(0, 2000),
			createdAt: new Date(),
			updatedAt: new Date()
		})
		.onConflictDoUpdate({
			target: [schema.metadataProvenance.bookId, schema.metadataProvenance.fieldName],
			set: {
				source,
				confidence: SOURCE_CONFIDENCE[source],
				valueSnapshot: url.slice(0, 2000),
				updatedAt: new Date()
			}
		});
}
