import path from 'node:path';
import { env } from '$env/dynamic/private';

const BOOKS_DIR = env.BOOKS_DIR || '/data/books';

const BAD_CHARS = /[\\/:*?"<>|]/g;

function sanitise(name: string): string {
	return name.replace(BAD_CHARS, '-').trim().replace(/\s+/g, ' ').substring(0, 100);
}

export function buildStoragePath(
	filename: string,
	metadata: { title?: string | null; author?: string | null }
): { relativePath: string; absolutePath: string } {
	const ext = path.extname(filename).toLowerCase();
	const base = path.basename(filename, ext);
	const uuid = crypto.randomUUID();

	const author = sanitise(metadata.author || '_Unknown');
	const title = sanitise(metadata.title || base);

	const fileName = `${title} - ${uuid}${ext}`;
	const relativePath = path.join(author, fileName);
	const absolutePath = path.join(BOOKS_DIR, relativePath);

	return { relativePath, absolutePath };
}

export function ensureBooksDir(): string {
	return BOOKS_DIR;
}
