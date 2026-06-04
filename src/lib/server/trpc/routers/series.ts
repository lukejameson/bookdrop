import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { router, authedProcedure } from '../trpc';
import { db } from '$lib/server/db';
import { series, bookSeries, books } from '$lib/server/db/schema';
import { eq, like } from 'drizzle-orm';
import { enrichBookList } from '../helpers';

export const seriesRouter = router({
	list: authedProcedure
		.input(z.object({ search: z.string().optional(), limit: z.number().min(1).max(100).default(50) }).optional())
		.query(async ({ input }) => {
			const limit = input?.limit ?? 50;
			const items = input?.search
				? await db
					.select()
					.from(series)
					.where(like(series.name, `%${input.search}%`))
					.orderBy(series.name)
					.limit(limit)
				: await db.select().from(series).orderBy(series.name).limit(limit);
			return { items };
		}),

	get: authedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ input }) => {
			const s = (await db.select().from(series).where(eq(series.id, input.id)).limit(1))[0];
			if (!s) throw new TRPCError({ code: 'NOT_FOUND' });

			const bookRows = await db
				.select()
				.from(bookSeries)
				.innerJoin(books, eq(bookSeries.bookId, books.id))
				.where(eq(bookSeries.seriesId, input.id))
				.orderBy(bookSeries.position);

			return {
				series: s,
				books: await enrichBookList(bookRows.map((r: any) => r.books))
			};
		})
});
