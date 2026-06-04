import { router } from './trpc';
import { bookRouter } from './routers/book';
import { authorRouter } from './routers/author';
import { seriesRouter } from './routers/series';
import { subjectRouter } from './routers/subject';
import { discoveryRouter } from './routers/discovery';

export const appRouter = router({
	book: bookRouter,
	author: authorRouter,
	series: seriesRouter,
	subject: subjectRouter,
	discovery: discoveryRouter
});

export type AppRouter = typeof appRouter;
