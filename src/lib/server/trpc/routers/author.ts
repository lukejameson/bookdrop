import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { router, authedProcedure } from '../trpc';
import { db } from '$lib/server/db';
import { authors, books, bookAuthors } from '$lib/server/db/schema';
import { eq, desc, like } from 'drizzle-orm';
import { enrichBookList } from '../helpers';

export const authorRouter = router({
	list: authedProcedure
		.input(z.object({ search: z.string().optional(), limit: z.number().min(1).max(100).default(50) }).optional())
		.query(async ({ input }) => {
			const limit = input?.limit ?? 50;
			const items = input?.search
				? await db
					.select()
					.from(authors)
					.where(like(authors.name, `%${input.search}%`))
					.orderBy(authors.name)
					.limit(limit)
				: await db.select().from(authors).orderBy(authors.name).limit(limit);
			return { items };
		}),

	listAll: authedProcedure
		.query(async () => {
			const items = await db.select().from(authors).orderBy(authors.name);
			return { items };
		}),

	get: authedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ input }) => {
			const author = (await db.select().from(authors).where(eq(authors.id, input.id)).limit(1))[0];
			if (!author) throw new TRPCError({ code: 'NOT_FOUND' });

			const bookRows = await db
				.select({
					id: books.id,
					filename: books.filename,
					storedPath: books.storedPath,
					format: books.format,
					size: books.size,
					source: books.source,
					uploadedAt: books.uploadedAt
				})
				.from(bookAuthors)
				.innerJoin(books, eq(bookAuthors.bookId, books.id))
				.where(eq(bookAuthors.authorId, input.id))
				.orderBy(desc(books.uploadedAt));

			return { author, books: await enrichBookList(bookRows as any) };
		})
});
