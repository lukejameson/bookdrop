import { Worker } from 'bullmq';
import fs from 'node:fs/promises';
import path from 'node:path';
import { redisConnection } from './connection';
import { bookQueue } from './queues';
import { db } from '$lib/server/db';
import { books } from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';
import { validateFile } from '$lib/server/upload/validate';
import { scanFile } from '$lib/server/upload/virus-scan';
import { extractEmbeddedMetadata, titleFromFilename, parseBookFilename } from '$lib/server/upload/metadata';
import { buildStoragePath } from '$lib/server/upload/path';
import { env } from '$env/dynamic/private';
import type { ProcessUploadData, UrlDownloadData, MetadataEnrichData, ZLibDownloadData } from './queues';

const zlibraryEnabled = env.ZLIBRARY_ENABLED === 'true';
let zlibrary: typeof import('$lib/server/zlibrary') | null = null;

async function getZLibrary() {
	if (!zlibraryEnabled) return null;
	if (!zlibrary) {
		zlibrary = await import('$lib/server/zlibrary');
	}
	return zlibrary;
}

const BOOKS_DIR = env.BOOKS_DIR || '/data/books';
const GOOGLE_BOOKS_KEY = env.GOOGLE_BOOKS_API_KEY;

let worker: Worker | null = null;

export function startWorker(): void {
	if (worker) return;

	console.log(`BullMQ worker starting (Google Books key: ${GOOGLE_BOOKS_KEY ? 'loaded' : 'NOT SET'})`);

	worker = new Worker(
		'book-processing',
		async (job) => {
			try {
				switch (job.name) {
					case 'process-upload':
						await handleProcessUpload(job.data as ProcessUploadData, job);
						break;
					case 'url-download':
						await handleUrlDownload(job.data as UrlDownloadData, job);
						break;
					case 'metadata-enrich':
						await handleMetadataEnrich(job.data as MetadataEnrichData, job);
						break;
					case 'zlib-download':
						if (zlibraryEnabled) {
							await handleZlibDownload(job.data as ZLibDownloadData, job);
						} else {
							throw new Error('Z-Library is disabled');
						}
						break;
				}
			} catch (err: any) {
				console.error(`Job ${job.id} failed:`, err);
				throw err;
			}
		},
		{ connection: redisConnection, concurrency: 2 }
	);

	worker.on('failed', (job, err) => {
		console.error(`Worker job ${job?.id} failed:`, err);
	});

	console.log('BullMQ worker started');
}

async function handleProcessUpload(data: ProcessUploadData, job: any) {
	await job.updateProgress(10);

	const buffer = await fs.readFile(data.tempPath);
	const ext = path.extname(data.originalFilename).slice(1);

	// Magic-byte validation
	await job.updateProgress(20);
	const validation = await validateFile(buffer, ext);
	if (!validation.valid) {
		await cleanupTemp(data.tempPath);
		await db.update(books).set({ metadataStatus: 'failed' }).where(eq(books.id, data.bookId)).run();
		throw new Error(`Validation failed: ${validation.error}`);
	}

	// Virus scan
	await job.updateProgress(40);
	const scan = await scanFile(buffer);
	if (!scan.clean) {
		await cleanupTemp(data.tempPath);
		await db.update(books).set({ metadataStatus: 'failed' }).where(eq(books.id, data.bookId)).run();
		throw new Error(`Virus detected: ${scan.signature}`);
	}

	// Extract embedded metadata
	await job.updateProgress(60);
	const embedded = await extractEmbeddedMetadata(buffer, ext);
	const parsed = parseBookFilename(data.originalFilename);
	const derivedTitle = embedded.title || parsed.title || titleFromFilename(data.originalFilename);
	const derivedAuthor = embedded.author || parsed.author;
	const metadataForPath = { title: derivedTitle, author: derivedAuthor };

	// Build storage path
	const { relativePath, absolutePath } = buildStoragePath(data.originalFilename, metadataForPath);
	await fs.mkdir(path.dirname(absolutePath), { recursive: true });
	
	// Copy then unlink (fs.rename fails across filesystems e.g. /tmp -> /home)
	await fs.copyFile(data.tempPath, absolutePath);
	await cleanupTemp(data.tempPath);

	await job.updateProgress(80);

	// Update DB
	await db
		.update(books)
		.set({
			storedPath: relativePath,
			format: validation.detectedType || null,
			size: buffer.length,
			filename: data.originalFilename,
			title: derivedTitle || null,
			author: derivedAuthor || null,
			description: embedded.description || null,
			isbn: embedded.isbn || null
		})
		.where(eq(books.id, data.bookId))
		.run();

	await job.updateProgress(100);

	// Queue metadata enrichment
	await bookQueue.add('metadata-enrich', { bookId: data.bookId });
}

async function handleUrlDownload(data: UrlDownloadData, job: any) {
	await job.updateProgress(5);

	const response = await fetch(data.url, {
		headers: { 'User-Agent': 'BookDrop/1.0' },
		redirect: 'follow',
		signal: AbortSignal.timeout(1_800_000)
	});

	if (!response.ok) {
		throw new Error(`Download failed: ${response.status}`);
	}

	// Stream download with real-time progress
	const contentLength = parseInt(response.headers.get('content-length') || '0');
	const reader = response.body?.getReader();
	if (!reader) {
		throw new Error('Response body is not readable');
	}

	const chunks: Uint8Array[] = [];
	let downloaded = 0;

	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
		downloaded += value.length;

		if (contentLength > 0) {
			const pct = Math.min(45, Math.round((downloaded / contentLength) * 40) + 5);
			await job.updateProgress(pct);
		}
	}

	await job.updateProgress(50);

	const buffer = Buffer.concat(chunks.map((c) => Buffer.from(c)));
	const tempPath = path.join('/tmp', `${data.bookId}.download`);
	await fs.writeFile(tempPath, buffer);

	await job.updateProgress(65);

	// Extract filename from Content-Disposition or URL
	const disposition = response.headers.get('content-disposition');
	let filename = data.bookId;
	if (disposition) {
		const match = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
		if (match) filename = decodeURIComponent(match[1].replace(/['"]/g, ''));
	} else {
		const urlPath = decodeURIComponent(new URL(data.url).pathname);
		filename = path.basename(urlPath) || data.bookId;
	}

	await job.updateProgress(80);

	// Chain to process-upload
	await bookQueue.add('process-upload', {
		bookId: data.bookId,
		tempPath,
		originalFilename: filename,
		source: 'url',
		sourceUrl: data.url
	});

	await job.updateProgress(100);
}

async function handleZlibDownload(data: ZLibDownloadData, job: any) {
	const zl = await getZLibrary();
	if (!zl) throw new Error('Z-Library is disabled');

	await job.updateProgress(10);

	// Fetch book detail to get download URL
	const detail = await zl.getBookDetail(data.zlibBookId);
	if (!detail.downloadUrl) {
		throw new Error(`No download URL available for Z-Library book ${data.zlibBookId}`);
	}

	await job.updateProgress(30);

	// Download file to temp path with progress
	const tempPath = path.join('/tmp', `${data.bookId}.download`);
	await zl.downloadBook(detail.downloadUrl, tempPath, async (downloaded: number, total: number) => {
		if (total > 0) {
			const pct = Math.min(75, Math.round((downloaded / total) * 45) + 30);
			await job.updateProgress(pct);
		}
	});

	await job.updateProgress(80);

	// Chain to process-upload
	await bookQueue.add('process-upload', {
		bookId: data.bookId,
		tempPath,
		originalFilename: data.originalFilename,
		source: 'url',
		sourceUrl: data.bookUrl
	});

	await job.updateProgress(100);
}

async function handleMetadataEnrich(data: MetadataEnrichData, job: any) {
	await job.updateProgress(10);

	const book = db.select().from(books).where(eq(books.id, data.bookId)).get();
	if (!book) throw new Error('Book not found');

	if (!GOOGLE_BOOKS_KEY) {
		console.warn(`[metadata-enrich ${data.bookId}] No GOOGLE_BOOKS_API_KEY configured; skipping enrichment`);
		await db.update(books).set({ metadataStatus: 'failed' }).where(eq(books.id, data.bookId)).run();
		return;
	}

	// Build candidate queries: title+author, title-only, author-only
	const queries: string[] = [];
	const title = book.title?.trim();
	const author = book.author?.trim();
	if (title && author) queries.push(`${title} ${author}`);
	if (title) queries.push(title);
	if (author) queries.push(author);

	if (queries.length === 0) {
		await db.update(books).set({ metadataStatus: 'failed' }).where(eq(books.id, data.bookId)).run();
		return;
	}

	await job.updateProgress(30);

	// Google Books treats '-' as NOT operator; sanitize queries
	function sanitizeQuery(q: string): string {
		return q.replace(/[-–—]+/g, ' ').replace(/\s+/g, ' ').trim();
	}

	async function searchGoogleBooks(q: string) {
		const searchUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(sanitizeQuery(q))}&key=${GOOGLE_BOOKS_KEY}&maxResults=1`;
		const res = await fetch(searchUrl, { signal: AbortSignal.timeout(15000) });
		if (!res.ok) throw new Error(`Google Books API error: ${res.status}`);
		const data = await res.json();
		return data.items?.[0]?.volumeInfo as any;
	}

	try {
		let item: any = null;
		for (const q of queries) {
			console.log(`[metadata-enrich ${data.bookId}] Searching: "${sanitizeQuery(q)}"`);
			item = await searchGoogleBooks(q);
			if (item) {
				console.log(`[metadata-enrich ${data.bookId}] Found result: "${item.title}" by ${item.authors?.[0] ?? 'unknown'}`);
				break;
			}
		}

		if (!item) {
			console.warn(`[metadata-enrich ${data.bookId}] No results from Google Books for queries:`, queries);
			await db.update(books).set({ metadataStatus: 'failed' }).where(eq(books.id, data.bookId)).run();
			return;
		}

		await job.updateProgress(60);

		const isbn = item.industryIdentifiers?.find((id: any) => id.type === 'ISBN_13')?.identifier
			|| item.industryIdentifiers?.find((id: any) => id.type === 'ISBN_10')?.identifier;

		let coverUrl: string | null = null;

		// Try Open Library cover by ISBN
		if (isbn) {
			const olUrl = `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`;
			const olRes = await fetch(olUrl, { method: 'HEAD', signal: AbortSignal.timeout(10000) });
			if (olRes.ok && !olRes.url.includes('blank')) {
				coverUrl = olUrl;
			}
		}

		// Fallback to Google Books thumbnail
		if (!coverUrl && item.imageLinks?.thumbnail) {
			coverUrl = item.imageLinks.thumbnail;
		}

		await job.updateProgress(90);

		await db
			.update(books)
			.set({
				title: item.title || book.title,
				author: item.authors?.[0] || book.author,
				description: item.description || book.description,
				isbn: isbn || book.isbn,
				coverUrl,
				metadataStatus: 'enriched'
			})
			.where(eq(books.id, data.bookId))
			.run();

		await job.updateProgress(100);
	} catch (err) {
		console.error(`[metadata-enrich ${data.bookId}] Error:`, err);
		await db.update(books).set({ metadataStatus: 'failed' }).where(eq(books.id, data.bookId)).run();
	}
}

async function cleanupTemp(tempPath: string) {
	try { await fs.unlink(tempPath); } catch { /* ignore */ }
}
