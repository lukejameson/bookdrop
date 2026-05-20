import { initTRPC, TRPCError } from '@trpc/server';
import { z } from 'zod';
import type { Context } from './context';
import { db } from '$lib/server/db';
import { books } from '$lib/server/db/schema';
import { eq, desc, like, and, or, sql } from 'drizzle-orm';
import { bookQueue } from '$lib/server/queue/queues';
import * as zlibrary from '$lib/server/zlibrary';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '$env/dynamic/private';

const t = initTRPC.context<Context>().create();
const router = t.router;
const publicProcedure = t.procedure;

const authedProcedure = t.procedure.use(({ ctx, next }) => {
	if (!ctx.user) throw new TRPCError({ code: 'UNAUTHORIZED' });
	return next({ ctx: { user: ctx.user } });
});

const zlibraryEnabled = env.ZLIBRARY_ENABLED === 'true';

const disabledError = () => {
	throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Z-Library is disabled. Set ZLIBRARY_ENABLED=true in .env' });
};

export const appRouter = router({
	book: router({
		list: authedProcedure
			.input(
				z.object({
					search: z.string().optional(),
					sort: z.enum(['title', 'author', 'date']).default('date'),
					order: z.enum(['asc', 'desc']).default('desc'),
					limit: z.number().min(1).max(100).default(50),
					offset: z.number().min(0).default(0)
				})
			)
			.query(async ({ input }) => {
				const conditions = [];
				if (input.search) {
					const term = `%${input.search}%`;
					conditions.push(
						or(
							like(books.title, term),
							like(books.author, term),
							like(books.filename, term)
						)
					);
				}

				let orderBy;
				switch (input.sort) {
					case 'title':
						orderBy = input.order === 'asc' ? books.title : desc(books.title);
						break;
					case 'author':
						orderBy = input.order === 'asc' ? books.author : desc(books.author);
						break;
					default:
						orderBy = input.order === 'asc' ? books.uploadedAt : desc(books.uploadedAt);
				}

				const where = conditions.length > 0 ? and(...conditions) : undefined;

				const items = db
					.select()
					.from(books)
					.where(where)
					.orderBy(orderBy)
					.limit(input.limit)
					.offset(input.offset)
					.all();

				const countResult = db
					.select({ count: sql<number>`count(*)` })
					.from(books)
					.where(where)
					.get();

				return { items, total: countResult?.count ?? 0 };
			}),

		get: authedProcedure
			.input(z.object({ id: z.string() }))
			.query(async ({ input }) => {
				const book = db.select().from(books).where(eq(books.id, input.id)).get();
				if (!book) throw new TRPCError({ code: 'NOT_FOUND' });
				return book;
			}),

		importUrl: authedProcedure
			.input(z.object({ url: z.string().url() }))
			.mutation(async ({ input }) => {
				const id = crypto.randomUUID();
				const now = new Date().toISOString();

				db.insert(books).values({
					id,
					filename: decodeURIComponent(path.basename(new URL(input.url).pathname)) || 'download',
					storedPath: '',
					source: 'url',
					sourceUrl: input.url,
					uploadedAt: now,
					metadataStatus: 'pending'
				}).run();

				const job = await bookQueue.add('url-download', { bookId: id, url: input.url });
				return { id, jobId: job.id };
			}),

		delete: authedProcedure
			.input(z.object({ id: z.string() }))
			.mutation(async ({ input }) => {
				const book = db.select().from(books).where(eq(books.id, input.id)).get();
				if (!book) throw new TRPCError({ code: 'NOT_FOUND' });

				if (book.storedPath) {
					try {
						await fs.unlink(path.join(env.BOOKS_DIR || '/data/books', book.storedPath));
					} catch { /* ignore missing file */ }
				}

				db.delete(books).where(eq(books.id, input.id)).run();
				return { deleted: true };
			}),

		refreshMetadata: authedProcedure
			.input(z.object({ id: z.string() }))
			.mutation(async ({ input }) => {
				const book = db.select().from(books).where(eq(books.id, input.id)).get();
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
				const book = db.select().from(books).where(eq(books.id, input.id)).get();
				if (!book) throw new TRPCError({ code: 'NOT_FOUND' });

				const updates: any = {};
				if (input.title !== undefined) updates.title = input.title || null;
				if (input.author !== undefined) updates.author = input.author || null;
				if (input.description !== undefined) updates.description = input.description || null;
				if (input.isbn !== undefined) updates.isbn = input.isbn || null;
				if (input.coverUrl !== undefined) updates.coverUrl = input.coverUrl || null;

				db.update(books).set(updates).where(eq(books.id, input.id)).run();
				return { updated: true };
			})
	}),

	zlibrary: router({
		search: authedProcedure
			.input(
				z.object({
					query: z.string().min(1),
					page: z.number().min(1).default(1),
					extensions: z.array(z.string()).optional(),
					languages: z.array(z.string()).optional()
				})
			)
			.query(async ({ input }) => {
				if (!zlibraryEnabled) disabledError();
				try {
					return await zlibrary.searchBooks(input.query, {
						page: input.page,
						extensions: input.extensions,
						languages: input.languages
					});
				} catch (err: any) {
					console.error('[zlibrary.search] Error:', err);
					throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: err.message });
				}
			}),

		getBook: authedProcedure
			.input(z.object({ bookId: z.string() }))
			.query(async ({ input }) => {
				if (!zlibraryEnabled) disabledError();
				try {
					return await zlibrary.getBookDetail(input.bookId);
				} catch (err: any) {
					console.error('[zlibrary.getBook] Error:', err);
					throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: err.message });
				}
			}),

		queueDownload: authedProcedure
			.input(z.object({ bookId: z.string(), bookUrl: z.string() }))
			.mutation(async ({ input }) => {
				if (!zlibraryEnabled) disabledError();
				const id = crypto.randomUUID();
				const now = new Date().toISOString();

				let filename = `zlibrary-${input.bookId}`;
				try {
					const detail = await zlibrary.getBookDetail(input.bookId);
					const ext = detail.extension || 'bin';
					filename = `${detail.name}.${ext}`;
				} catch { /* fallback filename */ }

				db.insert(books).values({
					id,
					filename,
					storedPath: '',
					source: 'url',
					sourceUrl: input.bookUrl,
					uploadedAt: now,
					metadataStatus: 'pending'
				}).run();

				const job = await bookQueue.add('zlib-download', {
					bookId: id,
					zlibBookId: input.bookId,
					bookUrl: input.bookUrl,
					originalFilename: filename
				});

				return { id, jobId: job.id };
			})
	})
});

export type AppRouter = typeof appRouter;
