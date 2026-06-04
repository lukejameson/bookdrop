import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { searchBooks, deduplicateBooks } from '$lib/server/discovery/isbndb';

export const GET: RequestHandler = async ({ url }) => {
	const q = url.searchParams.get('q')?.trim();
	const author = url.searchParams.get('author')?.trim();
	const series = url.searchParams.get('series')?.trim();
	const limit = Math.min(Number(url.searchParams.get('limit')) || 20, 100);
	const start = Date.now();

	try {
		const query = author || series || q;
		if (!query) return json({ error: 'Provide q, author, or series' }, { status: 400 });

		let column: 'title' | 'author' | undefined;
		if (author) column = 'author';

		const { books, total } = await searchBooks(query, { column, language: 'eng', pageSize: limit });

		return json({
			results: books.map((b) => ({
				title: b.title, author: b.author, isbn: b.isbn,
				year: b.publishYear, publisher: b.publisher,
				cover_url: b.coverUrl, has_desc: !!b.description,
				subjects: b.subjects
			})),
			total, query: author || series || q,
			time_ms: Date.now() - start
		});
	} catch (err: any) {
		return json({ error: err.message }, { status: 500 });
	}
};
