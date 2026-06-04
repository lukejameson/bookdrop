import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { router, authedProcedure } from '../trpc';
import { db } from '$lib/server/db';
import {
	books, bookMetadata, authors, bookAuthors, covers, metadataProvenance,
	subjects, bookSubjects, bookSeries
} from '$lib/server/db/schema';
import { eq, desc, like, and, or, sql, inArray, exists } from 'drizzle-orm';
import { bookQueue } from '$lib/server/queue/queues';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '$env/dynamic/private';
import { parseAuthors } from '$lib/server/upload/metadata';
import { enrichBookList, getBookDetail } from '../helpers';

export const bookRouter = router({
	list: authedProcedure
		.input(
			z.object({
				search: z.string().optional(),
				sort: z.enum(['title', 'author', 'date']).default('date'),
				order: z.enum(['asc', 'desc']).default('desc'),
				limit: z.number().min(1).max(100).default(50),
				offset: z.number().min(0).default(0),
				authorId: z.string().optional(),
				subjectId: z.string().optional(),
				seriesId: z.string().optional(),
				binding: z.string().optional(),
				ratingMin: z.number().min(0).max(5).optional()
			})
		)
		.query(async ({ input }) => {
			const conditions = [];
			if (input.search) {
				const term = `%${input.search}%`;
				conditions.push(
					or(
						like(books.filename, term),
						exists(
							db
								.select()
								.from(bookMetadata)
								.where(
									and(
										eq(bookMetadata.bookId, books.id),
										like(bookMetadata.title, term)
									)
								)
						),
						exists(
							db
								.select()
								.from(bookAuthors)
								.innerJoin(authors, eq(bookAuthors.authorId, authors.id))
								.where(
									and(
										eq(bookAuthors.bookId, books.id),
										like(authors.name, term)
									)
								)
						)
					)
				);
			}

			if (input.authorId) {
				conditions.push(
					exists(
						db
							.select()
							.from(bookAuthors)
							.where(
								and(
									eq(bookAuthors.bookId, books.id),
									eq(bookAuthors.authorId, input.authorId)
								)
							)
					)
				);
			}

			if (input.subjectId) {
				conditions.push(
					exists(
						db
							.select()
							.from(bookSubjects)
							.where(
								and(
									eq(bookSubjects.bookId, books.id),
									eq(bookSubjects.subjectId, input.subjectId)
								)
							)
					)
				);
			}

			if (input.seriesId) {
				conditions.push(
					exists(
						db
							.select()
							.from(bookSeries)
							.where(
								and(
									eq(bookSeries.bookId, books.id),
									eq(bookSeries.seriesId, input.seriesId)
								)
							)
					)
				);
			}

			if (input.binding) {
				conditions.push(
					exists(
						db
							.select()
							.from(bookMetadata)
							.where(
								and(
									eq(bookMetadata.bookId, books.id),
									eq(bookMetadata.binding, input.binding)
								)
							)
					)
				);
			}

			if (input.ratingMin != null && input.ratingMin > 0) {
				conditions.push(
					exists(
						db
							.select()
							.from(bookMetadata)
							.where(
								and(
									eq(bookMetadata.bookId, books.id),
									sql`${bookMetadata.rating} >= ${input.ratingMin}`
								)
							)
					)
				);
			}

			let orderBy;
			switch (input.sort) {
				case 'title':
					orderBy =
						input.order === 'asc'
							? sql`COALESCE(${bookMetadata.title}, ${books.title})`
							: desc(sql`COALESCE(${bookMetadata.title}, ${books.title})`);
					break;
				case 'author':
					orderBy =
						input.order === 'asc' ? books.author : desc(books.author);
					break;
				default:
					orderBy =
						input.order === 'asc' ? books.uploadedAt : desc(books.uploadedAt);
			}

			const where = conditions.length > 0 ? and(...conditions) : undefined;

			const bookRows = await db
				.select()
				.from(books)
				.where(where)
				.orderBy(orderBy)
				.limit(input.limit)
				.offset(input.offset);

			const countResult = (
				await db
					.select({ count: sql<number>`count(*)` })
					.from(books)
					.where(where)
			)[0];

			const items = await enrichBookList(bookRows);
			return { items, total: countResult?.count ?? 0 };
		}),

	listRecent: authedProcedure
		.input(z.object({ limit: z.number().min(1).max(50).default(20) }).optional())
		.query(async ({ input }) => {
			const limit = input?.limit ?? 20;
			const bookRows = await db
				.select()
				.from(books)
				.orderBy(desc(books.uploadedAt))
				.limit(limit);
			const items = await enrichBookList(bookRows);
			return { items };
		}),

	listUserSubjects: authedProcedure
		.query(async () => {
			const rows = await db
				.select({
					id: subjects.id,
					name: subjects.name,
					count: sql<number>`count(${books.id})`
				})
				.from(subjects)
				.innerJoin(bookSubjects, eq(bookSubjects.subjectId, subjects.id))
				.innerJoin(books, eq(bookSubjects.bookId, books.id))
				.groupBy(subjects.id, subjects.name)
				.orderBy(desc(sql<number>`count(${books.id})`));
			return { items: rows };
		}),

	get: authedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ input }) => {
			const book = await getBookDetail(input.id);
			if (!book) throw new TRPCError({ code: 'NOT_FOUND' });
			return book;
		}),

	importUrl: authedProcedure
		.input(z.object({ url: z.string().url() }))
		.mutation(async ({ input }) => {
			const id = crypto.randomUUID();

			await db.insert(books).values({
				id,
				filename: decodeURIComponent(path.basename(new URL(input.url).pathname)) || 'download',
				storedPath: '',
				source: 'url',
				sourceUrl: input.url,
				uploadedAt: new Date(),
				metadataStatus: 'pending'
			});

			const job = await bookQueue.add('url-download', { bookId: id, url: input.url });
			return { id, jobId: job.id };
		}),

	scanFolder: authedProcedure.mutation(async () => {
		const job = await bookQueue.add('scan-directory', {});
		return { jobId: job.id };
	}),

	delete: authedProcedure
		.input(z.object({ id: z.string() }))
		.mutation(async ({ input }) => {
			const book = (await db.select().from(books).where(eq(books.id, input.id)))[0];
			if (!book) throw new TRPCError({ code: 'NOT_FOUND' });

			if (book.storedPath) {
				try {
					await fs.unlink(path.join(env.BOOKS_DIR || '/data/books', book.storedPath));
				} catch {
					/* ignore missing file */
				}
			}

			await db.delete(books).where(eq(books.id, input.id));
			return { deleted: true };
		}),

	refreshMetadata: authedProcedure
		.input(z.object({ id: z.string() }))
		.mutation(async ({ input }) => {
			const book = (await db.select().from(books).where(eq(books.id, input.id)))[0];
			if (!book) throw new TRPCError({ code: 'NOT_FOUND' });

			const job = await bookQueue.add('metadata-enrich', { bookId: input.id });
			return { jobId: job.id };
		}),

	update: authedProcedure
		.input(
			z.object({
				id: z.string(),
				title: z.string().optional(),
				author: z.string().optional(),
				description: z.string().optional(),
				isbn: z.string().optional(),
				coverUrl: z.string().url().optional().or(z.literal(''))
			})
		)
		.mutation(async ({ input }) => {
			const book = (await db.select().from(books).where(eq(books.id, input.id)))[0];
			if (!book) throw new TRPCError({ code: 'NOT_FOUND' });

			await db.transaction(async (tx) => {
				const metaUpdates: Partial<typeof bookMetadata.$inferInsert> = {};
				if (input.title !== undefined) metaUpdates.title = input.title || null;
				if (input.description !== undefined)
					metaUpdates.description = input.description || null;
				if (input.isbn !== undefined) {
					const clean = input.isbn.replace(/-/g, '');
					metaUpdates.isbn13 = /^\d{13}$/.test(clean) ? clean : null;
					metaUpdates.isbn10 = /^\d{9}[\dXx]$/.test(clean) ? clean : null;
					if (!metaUpdates.isbn13 && !metaUpdates.isbn10 && clean.length === 10)
						metaUpdates.isbn10 = clean;
					if (!metaUpdates.isbn13 && !metaUpdates.isbn10 && clean.length === 13)
						metaUpdates.isbn13 = clean;
				}

				if (Object.keys(metaUpdates).length > 0) {
					const existing = await tx
						.select()
						.from(bookMetadata)
						.where(eq(bookMetadata.bookId, input.id))
						.limit(1);
					if (existing[0]) {
						await tx
							.update(bookMetadata)
							.set(metaUpdates)
							.where(eq(bookMetadata.bookId, input.id));
					} else {
						await tx.insert(bookMetadata).values({
							bookId: input.id,
							...metaUpdates
						});
					}

					for (const [field, value] of Object.entries(metaUpdates)) {
						await tx
							.insert(metadataProvenance)
							.values({
								bookId: input.id,
								fieldName: field,
								source: 'user_edit',
								confidence: 100,
								valueSnapshot: String(value ?? '').slice(0, 2000)
							})
							.onConflictDoUpdate({
								target: [metadataProvenance.bookId, metadataProvenance.fieldName],
								set: {
									source: 'user_edit',
									confidence: 100,
									valueSnapshot: String(value ?? '').slice(0, 2000),
									updatedAt: new Date()
								}
							});
					}
				}

				if (input.author !== undefined) {
					await tx.delete(bookAuthors).where(eq(bookAuthors.bookId, input.id));
					const names = parseAuthors(input.author);
					for (let i = 0; i < names.length; i++) {
						const name = names[i];
						let authorId: string;
						const existing = await tx
							.select({ id: authors.id })
							.from(authors)
							.where(eq(authors.name, name))
							.limit(1);
						if (existing[0]) {
							authorId = existing[0].id;
						} else {
							const [created] = await tx
								.insert(authors)
								.values({ name })
								.returning({ id: authors.id });
							authorId = created.id;
						}
						await tx.insert(bookAuthors).values({
							bookId: input.id,
							authorId,
							position: i
						});
					}
					await tx
						.insert(metadataProvenance)
						.values({
							bookId: input.id,
							fieldName: 'author',
							source: 'user_edit',
							confidence: 100,
							valueSnapshot: input.author.slice(0, 2000)
						})
						.onConflictDoUpdate({
							target: [metadataProvenance.bookId, metadataProvenance.fieldName],
							set: {
								source: 'user_edit',
								confidence: 100,
								valueSnapshot: input.author.slice(0, 2000),
								updatedAt: new Date()
							}
						});
				}

				if (input.coverUrl !== undefined) {
					if (input.coverUrl) {
						const existingCover = await tx
							.select()
							.from(covers)
							.where(
								and(
									eq(covers.bookId, input.id),
									eq(covers.url, input.coverUrl)
								)
							)
							.limit(1);
						if (!existingCover[0]) {
							const hasPrimary = await tx
								.select()
								.from(covers)
								.where(
									and(
										eq(covers.bookId, input.id),
										eq(covers.isPrimary, true)
									)
								)
								.limit(1);
							await tx.insert(covers).values({
								bookId: input.id,
								url: input.coverUrl,
								source: 'user_upload',
								isPrimary: !hasPrimary[0]
							});
						}
					} else {
						await tx
							.delete(covers)
							.where(
								and(
									eq(covers.bookId, input.id),
									eq(covers.isPrimary, true)
								)
							);
					}
					await tx
						.insert(metadataProvenance)
						.values({
							bookId: input.id,
							fieldName: 'cover',
							source: 'user_edit',
							confidence: 100,
							valueSnapshot: input.coverUrl.slice(0, 2000)
						})
						.onConflictDoUpdate({
							target: [metadataProvenance.bookId, metadataProvenance.fieldName],
							set: {
								source: 'user_edit',
								confidence: 100,
								valueSnapshot: input.coverUrl.slice(0, 2000),
								updatedAt: new Date()
							}
						});
				}
			});

			return { updated: true };
		})
});
