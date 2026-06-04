import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { router, authedProcedure } from '../trpc';
import { db } from '$lib/server/db';
import { subjects, bookSubjects, books } from '$lib/server/db/schema';
import { eq, desc, like } from 'drizzle-orm';
import { enrichBookList } from '../helpers';

export const subjectRouter = router({
	list: authedProcedure
		.input(z.object({ search: z.string().optional(), limit: z.number().min(1).max(100).default(50) }).optional())
		.query(async ({ input }) => {
			const limit = input?.limit ?? 50;
			const items = input?.search
				? await db
					.select()
					.from(subjects)
					.where(like(subjects.name, `%${input.search}%`))
					.orderBy(subjects.name)
					.limit(limit)
				: await db.select().from(subjects).orderBy(subjects.name).limit(limit);
			return { items };
		}),

	listAll: authedProcedure
		.query(async () => {
			const items = await db.select().from(subjects).orderBy(subjects.name);
			return { items };
		}),

	get: authedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ input }) => {
			const subject = (await db.select().from(subjects).where(eq(subjects.id, input.id)).limit(1))[0];
			if (!subject) throw new TRPCError({ code: 'NOT_FOUND' });

			const bookRows = await db
				.select()
				.from(bookSubjects)
				.innerJoin(books, eq(bookSubjects.bookId, books.id))
				.where(eq(bookSubjects.subjectId, input.id))
				.orderBy(desc(books.uploadedAt));

			return {
				subject,
				books: await enrichBookList(bookRows.map((r: any) => r.books))
			};
		})
});
