import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { router, authedProcedure } from '../trpc';
import { db } from '$lib/server/db';
import { books, authors, bookAuthors, bookMetadata, bookSubjects, subjects, bookSeries, series, publishers, downloadQueue } from '$lib/server/db/schema';
import { eq, sql, desc, isNotNull } from 'drizzle-orm';
import { bookQueue } from '$lib/server/queue/queues';
import * as isbndb from '$lib/server/discovery/isbndb';
import { searchAnnaByIsbn } from '$lib/server/discovery/annas-search';
import { isQuotaAvailable, getRemainingDownloads } from '$lib/server/discovery/quota';
import type { DiscoveryBook } from '$lib/server/discovery/types';

// ── Library stats (DB query, no external APIs) ─────

function normalizeKey(s: string): string {
	return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function ownedKey(title: string, author?: string): string {
	return `${normalizeKey(title)}|${normalizeKey(author || '')}`;
}

/** Check if a book's author matches the searched author — all significant name parts must appear */
function authorNameMatches(bookAuthor: string | undefined, searchedAuthor: string): boolean {
	if (!bookAuthor) return false;
	const bookLower = bookAuthor.toLowerCase();
	const searchLower = searchedAuthor.toLowerCase();
	const parts = searchLower.split(/\s+/).filter((p) => p.length > 1);
	if (parts.length === 0) return false;
	return parts.every((part) => bookLower.includes(part));
}

async function getLibraryStats() {
	const rows = await db
		.select({
			title: sql<string>`COALESCE(${bookMetadata.title}, ${books.title})`,
			author: authors.name,
			subject: subjects.name,
			seriesName: series.name,
			seriesPosition: bookSeries.position,
			publisherName: publishers.name
		})
		.from(books)
		.leftJoin(bookMetadata, eq(bookMetadata.bookId, books.id))
		.leftJoin(publishers, eq(bookMetadata.publisherId, publishers.id))
		.leftJoin(bookAuthors, eq(bookAuthors.bookId, books.id))
		.leftJoin(authors, eq(bookAuthors.authorId, authors.id))
		.leftJoin(bookSubjects, eq(bookSubjects.bookId, books.id))
		.leftJoin(subjects, eq(bookSubjects.subjectId, subjects.id))
		.leftJoin(bookSeries, eq(bookSeries.bookId, books.id))
		.leftJoin(series, eq(bookSeries.seriesId, series.id))
		.where(eq(books.metadataStatus, 'enriched'));

	const ownedKeys = new Set<string>();
	const authorCounts = new Map<string, number>();
	const subjectCounts = new Map<string, number>();
	const publisherCounts = new Map<string, number>();
	const ownedSeries = new Map<string, number[]>();

	for (const r of rows) {
		const key = ownedKey(r.title || '', r.author || '');
		ownedKeys.add(key);
		if (r.author) authorCounts.set(r.author, (authorCounts.get(r.author) || 0) + 1);
		if (r.subject) subjectCounts.set(r.subject, (subjectCounts.get(r.subject) || 0) + 1);
		if (r.publisherName) publisherCounts.set(r.publisherName, (publisherCounts.get(r.publisherName) || 0) + 1);
		if (r.seriesName && r.seriesPosition != null) {
			if (!ownedSeries.has(r.seriesName)) ownedSeries.set(r.seriesName, []);
			ownedSeries.get(r.seriesName)!.push(r.seriesPosition);
		}
	}

	const topAuthors = [...authorCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n);
	const topSubjects = [...subjectCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n);
	const topPublishers = [...publisherCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n);

	return { ownedKeys, topAuthors, topSubjects, topPublishers, ownedSeries };
}

function filterOwned(books: DiscoveryBook[], ownedKeys: Set<string>, limit: number): DiscoveryBook[] {
	return isbndb.deduplicateBooks(books)
		.filter((b) => !ownedKeys.has(ownedKey(b.title, b.author)))
		.filter((b) => !b.language || b.language.toLowerCase().startsWith('en'))
		.slice(0, limit);
}

// ── Router ───────────────────────────────────────────

export const discoveryRouter = router({
	// ── Library ────────────────────────────────────

	getLibraryBooks: authedProcedure.query(async () => {
		try {
			const rows = await db
				.select({
					title: sql<string>`COALESCE(${bookMetadata.title}, ${books.title})`,
					author: authors.name,
					isbn: bookMetadata.isbn13
				})
				.from(books)
				.leftJoin(bookMetadata, eq(bookMetadata.bookId, books.id))
				.leftJoin(bookAuthors, eq(bookAuthors.bookId, books.id))
				.leftJoin(authors, eq(bookAuthors.authorId, authors.id))
				.where(eq(books.metadataStatus, 'enriched'));
			return rows.filter((r) => r.title && r.author).map((r) => ({
				title: r.title as string,
				author: r.author as string,
				isbn: r.isbn || undefined
			}));
		} catch {
			return [];
		}
	}),

	// ── Search ──────────────────────────────────────

	search: authedProcedure
		.input(z.object({
			query: z.string().min(1),
			limit: z.number().min(1).max(50).default(20),
			page: z.number().min(1).default(1),
			column: z.enum(['title', 'author', 'date_published', 'subjects']).optional(),
			year: z.number().optional(),
			language: z.string().optional(),
			publishedFrom: z.string().optional(),
			publishedTo: z.string().optional(),
			shouldMatchAll: z.boolean().optional()
		}))
		.query(async ({ input }) => {
			const { books, total } = await isbndb.searchBooks(input.query, {
				column: input.column,
				year: input.year,
				language: input.language || 'eng',
				page: input.page,
				pageSize: input.limit,
				publishedFrom: input.publishedFrom,
				publishedTo: input.publishedTo,
				shouldMatchAll: input.shouldMatchAll
			});
			return { items: isbndb.sortByCover(books), total };
		}),

	// ── Browse ──────────────────────────────────────

	browseAuthor: authedProcedure
		.input(z.object({ name: z.string().min(1), page: z.number().min(1).default(1), pageSize: z.number().min(1).max(100).default(20) }))
		.query(async ({ input }) => {
			const result = await isbndb.browseAuthor(input.name, { page: input.page, pageSize: input.pageSize, language: 'eng' });
			if (!result) throw new TRPCError({ code: 'NOT_FOUND', message: 'Author not found' });
			return { name: input.name, books: isbndb.sortByCover(result.books), total: result.total, page: input.page, pageSize: input.pageSize };
		}),

	browseSubject: authedProcedure
		.input(z.object({ name: z.string().min(1), page: z.number().min(1).default(1), pageSize: z.number().min(1).max(100).default(20) }))
		.query(async ({ input }) => {
			const result = await isbndb.browseSubject(input.name, { page: input.page, pageSize: input.pageSize, language: 'eng' });
			if (!result) throw new TRPCError({ code: 'NOT_FOUND', message: 'Subject not found' });
			return { name: input.name, books: isbndb.sortByCover(result.books), total: result.total, page: input.page, pageSize: input.pageSize };
		}),

	browsePublisher: authedProcedure
		.input(z.object({ name: z.string().min(1), page: z.number().min(1).default(1), pageSize: z.number().min(1).max(100).default(20) }))
		.query(async ({ input }) => {
			const result = await isbndb.browsePublisher(input.name, { page: input.page, pageSize: input.pageSize, language: 'eng' });
			if (!result) throw new TRPCError({ code: 'NOT_FOUND', message: 'Publisher not found' });
			return { name: input.name, books: isbndb.sortByCover(result.books), total: result.total, page: input.page, pageSize: input.pageSize };
		}),

	// ── Recommendations (ISBNdb-powered) ────────────

	getRecommendations: authedProcedure
		.input(z.object({ limit: z.number().min(1).max(50).default(12), seed: z.number().default(0) }).optional())
		.query(async ({ input }) => {
			try {
				const limit = input?.limit ?? 12;
				const stats = await getLibraryStats();
				const results: DiscoveryBook[] = [];

				for (const author of stats.topAuthors.slice(0, 2)) {
					const r = await isbndb.browseAuthor(author, { pageSize: 15, language: 'eng' });
					if (r) {
						const matched = r.books.filter((b) => authorNameMatches(b.author, author));
						results.push(...matched);
					}
				}
				if (results.length < limit) {
					const { books: popular } = await isbndb.searchBooks('fiction', { language: 'eng', pageSize: limit * 2 });
					results.push(...popular);
				}
				return { items: filterOwned(results, stats.ownedKeys, limit) };
			} catch (err: any) {
				console.warn('[discovery] getRecommendations failed:', err.message);
				return { items: [] };
			}
		}),

	getPopular: authedProcedure
		.input(z.object({ limit: z.number().min(1).max(50).default(20) }).optional())
		.query(async ({ input }) => {
			try {
				const limit = input?.limit ?? 20;
				const { books } = await isbndb.searchBooks('fiction', { language: 'eng', pageSize: limit * 2 });
				return { items: isbndb.deduplicateBooks(books).filter((b) => !b.language || b.language.toLowerCase().startsWith('en')).slice(0, limit) };
			} catch (err: any) {
				console.warn('[discovery] getPopular failed:', err.message);
				return { items: [] };
			}
		}),

	getUserTopAuthors: authedProcedure
		.input(z.object({ limit: z.number().min(1).max(50).default(12) }).optional())
		.query(async ({ input }) => {
			try {
				const limit = input?.limit ?? 12;
				const stats = await getLibraryStats();
				if (stats.topAuthors.length === 0) {
					const { books } = await isbndb.searchBooks('fiction', { language: 'eng', pageSize: limit });
					return { items: books, title: 'Popular Fiction', entityName: undefined };
				}
				const author = stats.topAuthors[0];
				const r = await isbndb.browseAuthor(author, { pageSize: 20, language: 'eng' });
				const matched = r ? r.books.filter((b) => authorNameMatches(b.author, author)) : [];
				const books = filterOwned(matched, stats.ownedKeys, limit);
				return { items: books, title: `More from ${author}`, entityName: author };
			} catch (err: any) {
				console.warn('[discovery] getUserTopAuthors failed:', err.message);
				return { items: [], title: 'Top Authors', entityName: undefined };
			}
		}),

	getUserTopSubjects: authedProcedure
		.input(z.object({ limit: z.number().min(1).max(50).default(12) }).optional())
		.query(async ({ input }) => {
			try {
				const limit = input?.limit ?? 12;
				const stats = await getLibraryStats();
				if (stats.topSubjects.length === 0) {
					const { books } = await isbndb.searchBooks('science fiction', { language: 'eng', pageSize: limit });
					return { items: books, title: 'Science Fiction', entityName: undefined };
				}
				const subject = stats.topSubjects[0];
				const r = await isbndb.browseSubject(subject, { pageSize: 20, language: 'eng' });
				const books = r ? filterOwned(r.books, stats.ownedKeys, limit) : [];
				return { items: books, title: subject, entityName: subject };
			} catch (err: any) {
				console.warn('[discovery] getUserTopSubjects failed:', err.message);
				return { items: [], title: 'Top Genres', entityName: undefined };
			}
		}),

	getUserSeriesContinuations: authedProcedure
		.input(z.object({ limit: z.number().min(1).max(50).default(12) }).optional())
		.query(async ({ input }) => {
			try {
				const limit = input?.limit ?? 12;
				const stats = await getLibraryStats();
				const incompleteSeries = [...stats.ownedSeries.entries()].filter(([, p]) => p.length >= 1);
				if (incompleteSeries.length === 0) {
					const { books } = await isbndb.searchBooks('bestseller', { language: 'eng', pageSize: limit });
					return { items: isbndb.sortByCover(books).slice(0, limit), title: 'Popular Series', entityName: undefined };
				}
				const [name] = incompleteSeries[0];
				const { books } = await isbndb.searchBooks(name, { language: 'eng', pageSize: limit * 2 });
				return { items: filterOwned(books, stats.ownedKeys, limit), title: `Continue ${name}`, entityName: name };
			} catch (err: any) {
				console.warn('[discovery] getUserSeriesContinuations failed:', err.message);
				return { items: [], title: 'Continue Series', entityName: undefined };
			}
		}),

	getUserTopPublishers: authedProcedure
		.input(z.object({ limit: z.number().min(1).max(50).default(12) }).optional())
		.query(async ({ input }) => {
			try {
				const limit = input?.limit ?? 12;
				const stats = await getLibraryStats();
				if (stats.topPublishers.length === 0) {
					const { books } = await isbndb.searchBooks('bestseller', { language: 'eng', pageSize: limit });
					return { items: books, title: 'Popular Books', entityName: undefined };
				}
				const publisher = stats.topPublishers[0];
				const r = await isbndb.browsePublisher(publisher, { pageSize: 20, language: 'eng' });
				const books = r ? filterOwned(r.books, stats.ownedKeys, limit) : [];
				return { items: books, title: `From ${publisher}`, entityName: publisher };
			} catch (err: any) {
				console.warn('[discovery] getUserTopPublishers failed:', err.message);
				return { items: [], title: 'Popular Books', entityName: undefined };
			}
		}),

	getCuratedRecommendations: authedProcedure
		.input(z.object({
			type: z.enum(['top_authors', 'top_subjects', 'series_continuations', 'top_publishers', 'generic']),
			limit: z.number().min(1).max(50).default(12),
			model: z.string().optional(),
			seed: z.number().default(0),
			useCache: z.boolean().default(true)
		}))
		.query(async ({ input }) => {
			try {
			const stats = await getLibraryStats();
			let items: DiscoveryBook[] = [];
			let title = 'Recommendations';
			let entityName: string | undefined;

			switch (input.type) {
				case 'top_authors': {
					const author = stats.topAuthors[0];
					const r = author ? await isbndb.browseAuthor(author, { pageSize: 25, language: 'eng' }) : null;
					const matched = r ? r.books.filter((b) => authorNameMatches(b.author, author)) : [];
					items = filterOwned(matched, stats.ownedKeys, input.limit);
					title = author ? `More from ${author}` : 'Popular Fiction';
					entityName = author;
					break;
				}
				case 'top_subjects': {
					const subject = stats.topSubjects[0];
					const r = subject ? await isbndb.browseSubject(subject, { pageSize: 25, language: 'eng' }) : null;
					items = r ? filterOwned(r.books, stats.ownedKeys, input.limit) : [];
					title = subject || 'Popular Fiction';
					entityName = subject;
					break;
				}
				case 'series_continuations': {
					const incomplete = [...stats.ownedSeries.entries()].filter(([, p]) => p.length >= 1);
					const name = incomplete[0]?.[0];
					if (name) {
						const { books } = await isbndb.searchBooks(name, { language: 'eng', pageSize: input.limit * 2 });
						items = filterOwned(books, stats.ownedKeys, input.limit);
						title = `Continue ${name}`;
						entityName = name;
					} else {
						const { books } = await isbndb.searchBooks('bestseller', { language: 'eng', pageSize: input.limit });
						items = books.slice(0, input.limit);
						title = 'Popular Series';
					}
					break;
				}
				case 'top_publishers': {
					const pub = stats.topPublishers[0];
					const r = pub ? await isbndb.browsePublisher(pub, { pageSize: 25, language: 'eng' }) : null;
					items = r ? filterOwned(r.books, stats.ownedKeys, input.limit) : [];
					title = pub ? `From ${pub}` : 'Popular Books';
					entityName = pub;
					break;
				}
				default: {
					const r = await isbndb.searchBooks('fiction', { language: 'eng', pageSize: input.limit * 2 });
					items = filterOwned(r.books, stats.ownedKeys, input.limit);
					title = 'Recommended for You';
				}
			}

			return { items, title, entityName, fromCache: false, model: '' };
			} catch (err: any) {
				console.warn('[discovery] getCuratedRecommendations failed:', err.message);
				return { items: [], title: 'Recommendations', entityName: undefined, fromCache: false, model: '' };
			}
		}),

	refreshCuratedSection: authedProcedure
		.input(z.object({
			type: z.enum(['top_authors', 'top_subjects', 'series_continuations', 'top_publishers', 'generic']),
			limit: z.number().min(1).max(50).default(12),
		}))
		.query(async ({ input }) => {
			try {
			const stats = await getLibraryStats();
			let items: DiscoveryBook[] = [];
			let title = 'Recommendations';
			let entityName: string | undefined;

			switch (input.type) {
				case 'top_authors': {
					const author = stats.topAuthors[0];
					const r = author ? await isbndb.browseAuthor(author, { pageSize: 25, language: 'eng' }) : null;
					const matched = r ? r.books.filter((b) => authorNameMatches(b.author, author)) : [];
					items = filterOwned(matched, stats.ownedKeys, input.limit);
					title = author ? `More from ${author}` : 'Popular Fiction';
					entityName = author;
					break;
				}
				case 'top_subjects': {
					const subject = stats.topSubjects[0];
					const r = subject ? await isbndb.browseSubject(subject, { pageSize: 25, language: 'eng' }) : null;
					items = r ? filterOwned(r.books, stats.ownedKeys, input.limit) : [];
					title = subject || 'Popular Fiction';
					entityName = subject;
					break;
				}
				case 'series_continuations': {
					const incomplete = [...stats.ownedSeries.entries()].filter(([, p]) => p.length >= 1);
					const name = incomplete[0]?.[0];
					if (name) {
						const { books } = await isbndb.searchBooks(name, { language: 'eng', pageSize: input.limit * 2 });
						items = filterOwned(books, stats.ownedKeys, input.limit);
						title = `Continue ${name}`;
						entityName = name;
					}
					break;
				}
				case 'top_publishers': {
					const pub = stats.topPublishers[0];
					const r = pub ? await isbndb.browsePublisher(pub, { pageSize: 25, language: 'eng' }) : null;
					items = r ? filterOwned(r.books, stats.ownedKeys, input.limit) : [];
					title = pub ? `From ${pub}` : 'Popular Books';
					entityName = pub;
					break;
				}
				default: {
					const r = await isbndb.searchBooks('fiction', { language: 'eng', pageSize: input.limit * 2 });
					items = filterOwned(r.books, stats.ownedKeys, input.limit);
					title = 'Recommended for You';
				}
			}
			return { items, title, entityName, fromCache: false, model: '' };
			} catch (err: any) {
				console.warn('[discovery] refreshCuratedSection failed:', err.message);
				return { items: [], title: 'Recommendations', entityName: undefined, fromCache: false, model: '' };
			}
		}),

	// ── Prices ─────────────────────────────────────

	getBookPrices: authedProcedure
		.input(z.object({ isbn: z.string() }))
		.query(async ({ input }) => {
			const book = await isbndb.getBookByIsbn(input.isbn, true);
			return { items: book?.prices || [] };
		}),

	// ── Downloads (Anna's Archive) ─────────────────

	getFormats: authedProcedure
		.input(z.object({ isbn: z.string(), title: z.string().optional(), author: z.string().optional() }))
		.query(async ({ input }) => {
			const fallback = input.title ? (input.author ? `${input.title} ${input.author}` : input.title) : undefined;
			let results = await searchAnnaByIsbn(input.isbn, input.title, fallback);
			if (results.length > 0) return { items: results };
			// Try related editions
			const book = await isbndb.getBookByIsbn(input.isbn);
			if (book?.otherIsbns) {
				for (const ed of book.otherIsbns) {
					results = await searchAnnaByIsbn(ed.isbn, input.title, fallback);
					if (results.length > 0) return { items: results };
				}
			}
			return { items: [] };
		}),

	queueDownload: authedProcedure
		.input(z.object({ isbn: z.string(), md5: z.string(), title: z.string(), author: z.string().optional(), coverUrl: z.string().optional(), description: z.string().optional(), selectedFormat: z.string().optional() }))
		.mutation(async ({ input }) => {
			if (!(await isQuotaAvailable())) {
				throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: 'Daily download quota exceeded (25/day)' });
			}
			const id = crypto.randomUUID();
			await db.insert(downloadQueue).values({
				id, isbn: input.isbn, title: input.title, author: input.author || null,
				coverUrl: input.coverUrl || null, description: input.description || null,
				selectedFormat: input.selectedFormat || null, md5: input.md5, status: 'pending', progress: 0
			});
			const job = await bookQueue.add('discovery-download', {
				queueId: id, isbn: input.isbn, md5: input.md5, title: input.title,
				author: input.author, coverUrl: input.coverUrl, description: input.description,
				selectedFormat: input.selectedFormat
			});
			return { queueId: id, jobId: job.id };
		}),

	listQueue: authedProcedure
		.input(z.object({ limit: z.number().min(1).max(100).default(50) }).optional())
		.query(async ({ input }) => {
			const limit = input?.limit ?? 50;
			const items = await db.select().from(downloadQueue).orderBy(desc(downloadQueue.createdAt)).limit(limit);
			return { items, remaining: await getRemainingDownloads() };
		}),

	cancelDownload: authedProcedure
		.input(z.object({ id: z.string() }))
		.mutation(async ({ input }) => {
			const item = (await db.select().from(downloadQueue).where(eq(downloadQueue.id, input.id)))[0];
			if (!item) throw new TRPCError({ code: 'NOT_FOUND' });
			if (item.status === 'completed') {
				throw new TRPCError({ code: 'BAD_REQUEST', message: 'Cannot cancel a completed download' });
			}
			// Try to remove any stuck BullMQ job
			try {
				const jobs = await bookQueue.getJobs(['waiting', 'active', 'delayed']);
				for (const job of jobs) {
					if (job.data?.queueId === input.id || job.data?.isbn === item.isbn) {
						await job.remove().catch(() => {});
					}
				}
			} catch { /* queue might be down */ }
			await db.update(downloadQueue).set({ status: 'cancelled' }).where(eq(downloadQueue.id, input.id));
			return { cancelled: true };
		})
});
