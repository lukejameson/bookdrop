import { db } from '$lib/server/db';
import {
	books,
	bookMetadata,
	authors,
	bookAuthors,
	covers,
	metadataProvenance,
	series,
	bookSeries,
	subjects,
	bookSubjects
} from '$lib/server/db/schema';
import { eq, desc, and, inArray } from 'drizzle-orm';
import { hasCachedCover, cachedCoverPath } from '$lib/server/discovery/cover-cache';

export async function enrichBookList(bookRows: typeof books.$inferSelect[]) {
	if (bookRows.length === 0) return [];
	const ids = bookRows.map((b) => b.id);

	const metaRows = await db
		.select()
		.from(bookMetadata)
		.where(inArray(bookMetadata.bookId, ids));

	const authorRows = await db
		.select({
			bookId: bookAuthors.bookId,
			name: authors.name,
			role: bookAuthors.role,
			position: bookAuthors.position
		})
		.from(bookAuthors)
		.innerJoin(authors, eq(bookAuthors.authorId, authors.id))
		.where(inArray(bookAuthors.bookId, ids))
		.orderBy(bookAuthors.position);

	const coverRows = await db
		.select()
		.from(covers)
		.where(and(inArray(covers.bookId, ids), eq(covers.isPrimary, true)));

	const metaMap = new Map(metaRows.map((m) => [m.bookId, m]));
	const authorsMap = new Map<string, Array<{ name: string; role: string }>>();
	for (const a of authorRows) {
		if (!authorsMap.has(a.bookId)) authorsMap.set(a.bookId, []);
		authorsMap.get(a.bookId)!.push({ name: a.name, role: a.role });
	}

	const coverMap = new Map<string, typeof covers.$inferSelect>();
	for (const c of coverRows) {
		let url = c.url;
		if (url.startsWith('http') && (await hasCachedCover(url))) {
			url = cachedCoverPath(url);
		}
		coverMap.set(c.bookId, { ...c, url });
	}

	return bookRows.map((book) => {
		const meta = metaMap.get(book.id);
		const bookAuthors = authorsMap.get(book.id) ?? [];
		const cover = coverMap.get(book.id);
		return {
			...book,
			title: meta?.title ?? book.title,
			author: bookAuthors.map((a) => a.name).join(', ') || book.author,
			description: meta?.description ?? book.description,
			coverUrl: cover?.url ?? book.coverUrl,
			isbn: meta?.isbn13 ?? meta?.isbn10 ?? book.isbn,
			_metadata: meta,
			_authors: bookAuthors,
			_cover: cover
		};
	});
}

export async function getBookDetail(bookId: string) {
	const book = (await db.select().from(books).where(eq(books.id, bookId)).limit(1))[0];
	if (!book) return null;

	const meta = (
		await db.select().from(bookMetadata).where(eq(bookMetadata.bookId, bookId)).limit(1)
	)[0];

	const authorRows = await db
		.select({ name: authors.name, role: bookAuthors.role, position: bookAuthors.position })
		.from(bookAuthors)
		.innerJoin(authors, eq(bookAuthors.authorId, authors.id))
		.where(eq(bookAuthors.bookId, bookId))
		.orderBy(bookAuthors.position);

	const coverRows = await db
		.select()
		.from(covers)
		.where(eq(covers.bookId, bookId))
		.orderBy(desc(covers.isPrimary));

	const provenanceRows = await db
		.select()
		.from(metadataProvenance)
		.where(eq(metadataProvenance.bookId, bookId));

	const seriesRows = await db
		.select({ name: series.name, position: bookSeries.position })
		.from(bookSeries)
		.innerJoin(series, eq(bookSeries.seriesId, series.id))
		.where(eq(bookSeries.bookId, bookId));

	const subjectRows = await db
		.select({ name: subjects.name })
		.from(bookSubjects)
		.innerJoin(subjects, eq(bookSubjects.subjectId, subjects.id))
		.where(eq(bookSubjects.bookId, bookId));

	return {
		...book,
		title: meta?.title ?? book.title,
		author: authorRows.map((a) => a.name).join(', ') || book.author,
		description: meta?.description ?? book.description,
		coverUrl: coverRows.find((c) => c.isPrimary)?.url ?? book.coverUrl,
		isbn: meta?.isbn13 ?? meta?.isbn10 ?? book.isbn,
		metadata: meta,
		authors: authorRows,
		covers: coverRows,
		provenance: provenanceRows,
		series: seriesRows,
		subjects: subjectRows
	};
}
