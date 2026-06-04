import { error } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { books } from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { env } from '$env/dynamic/private';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, locals }) => {
	if (!locals.user) {
		throw error(401, 'Unauthorized');
	}

	const book = (await db.select().from(books).where(eq(books.id, params.id)).limit(1))[0];
	if (!book) {
		throw error(404, 'Book not found');
	}

	if (!book.storedPath) {
		throw error(404, 'File not available');
	}

	const filePath = path.join(env.BOOKS_DIR || '/data/books', book.storedPath);

	// Verify file exists and get size before streaming
	let fileSize: number;
	try {
		const stat = await fsPromises.stat(filePath);
		fileSize = stat.size;
	} catch {
		throw error(404, 'File not found on disk');
	}

	const ext = path.extname(book.filename) || '.bin';
	const mimeTypes: Record<string, string> = {
		'.pdf': 'application/pdf',
		'.epub': 'application/epub+zip',
		'.mobi': 'application/x-mobipocket-ebook',
		'.azw3': 'application/vnd.amazon.ebook',
		'.azw': 'application/vnd.amazon.ebook',
		'.cbz': 'application/vnd.comicbook+zip',
		'.cbr': 'application/vnd.comicbook-rar',
		'.txt': 'text/plain',
		'.html': 'text/html',
		'.rtf': 'application/rtf',
		'.djvu': 'image/vnd.djvu',
		'.fb2': 'application/xml'
	};

	const contentType = mimeTypes[ext.toLowerCase()] || 'application/octet-stream';

	// Stream the file instead of buffering in memory
	const fileStream = fs.createReadStream(filePath);
	const stream = new ReadableStream({
		start(controller) {
			fileStream.on('data', (chunk: Buffer) => controller.enqueue(new Uint8Array(chunk)));
			fileStream.on('end', () => controller.close());
			fileStream.on('error', () => controller.close());
		}
	});

	return new Response(stream, {
		headers: {
			'Content-Type': contentType,
			'Content-Disposition': `attachment; filename="${encodeURIComponent(book.filename)}"`,
			'Content-Length': String(fileSize)
		}
	});
};
