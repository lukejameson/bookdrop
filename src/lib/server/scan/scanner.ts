import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { db } from '$lib/server/db';
import { books } from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';
import { env } from '$env/dynamic/private';

const BOOKS_DIR = env.BOOKS_DIR || '/data/books';

const ALLOWED_EXTENSIONS = new Set([
	'pdf', 'epub', 'mobi', 'azw3', 'azw', 'prc',
	'cbz', 'cbr', 'cb7', 'cbt',
	'fb2', 'fb3',
	'djvu', 'djv',
	'txt', 'html', 'htm', 'rtf',
	'zip', 'rar', '7z'
]);

export interface ScannedFile {
	absolutePath: string;
	relativePath: string;
	filename: string;
	extension: string;
}

export async function* walkDirectory(dir: string): AsyncGenerator<ScannedFile> {
	const entries = await fs.readdir(dir, { withFileTypes: true });
	for (const entry of entries) {
		const absolutePath = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			yield* walkDirectory(absolutePath);
		} else if (entry.isFile()) {
			const ext = path.extname(entry.name).slice(1).toLowerCase();
			if (ALLOWED_EXTENSIONS.has(ext)) {
				yield {
					absolutePath,
					relativePath: path.relative(BOOKS_DIR, absolutePath),
					filename: entry.name,
					extension: ext
				};
			}
		}
	}
}

export async function computeFileHash(filePath: string): Promise<string> {
	const hash = crypto.createHash('sha256');
	const handle = await fs.open(filePath, 'r');
	try {
		const stream = handle.createReadStream();
		for await (const chunk of stream) {
			hash.update(chunk);
		}
	} finally {
		await handle.close();
	}
	return hash.digest('hex');
}

export async function findBookByPath(relativePath: string): Promise<string | undefined> {
	const result = await db
		.select({ id: books.id })
		.from(books)
		.where(eq(books.storedPath, relativePath))
		.limit(1);
	return result[0]?.id;
}

export async function findBookByHash(fileHash: string): Promise<{ id: string; title: string | null; author: string | null; description: string | null; coverUrl: string | null; isbn: string | null } | undefined> {
	const result = await db
		.select({
			id: books.id,
			title: books.title,
			author: books.author,
			description: books.description,
			coverUrl: books.coverUrl,
			isbn: books.isbn
		})
		.from(books)
		.where(eq(books.fileHash, fileHash))
		.limit(1);
	return result[0];
}
