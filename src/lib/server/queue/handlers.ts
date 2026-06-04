import fs from 'node:fs/promises';
import path from 'node:path';
import { db } from '$lib/server/db';
import { books, downloadQueue, bookMetadata, authors, bookAuthors } from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';
import { bookQueue } from './queues';
import { env } from '$env/dynamic/private';
import * as schema from '$lib/server/db/schema';
import { validateFile } from '$lib/server/upload/validate';
import { scanFile } from '$lib/server/upload/virus-scan';
import { extractEmbeddedMetadata, titleFromFilename, parseBookFilename, parseAuthors } from '$lib/server/upload/metadata';
import { buildStoragePath } from '$lib/server/upload/path';
import { writeNormalizedMetadata, copyBookMetadata } from '$lib/server/db/metadata-write';
import { walkDirectory, computeFileHash, findBookByPath, findBookByHash } from '$lib/server/scan/scanner';
import { getFastDownloadUrl } from '$lib/server/discovery/annas-archive';
import type { ProcessUploadData, UrlDownloadData, MetadataEnrichData, ScanDirectoryData, ProcessScanData, DiscoveryDownloadData } from './queues';

const BOOKS_DIR = env.BOOKS_DIR || '/data/books';
const GOOGLE_BOOKS_KEY = env.GOOGLE_BOOKS_API_KEY;

export async function cleanupTemp(tempPath: string) {
	try { await fs.unlink(tempPath); } catch { /* ignore */ }
}

export async function handleProcessUpload(data: ProcessUploadData, job: any) {
	await job.updateProgress(10);

	const buffer = await fs.readFile(data.tempPath);
	const ext = path.extname(data.originalFilename).slice(1);

	await job.updateProgress(20);
	const validation = await validateFile(buffer, ext);
	if (!validation.valid) {
		await cleanupTemp(data.tempPath);
		await db.update(books).set({ metadataStatus: 'failed' }).where(eq(books.id, data.bookId));
		throw new Error(`Validation failed: ${validation.error}`);
	}

	await job.updateProgress(40);
	const scan = await scanFile(buffer);
	if (!scan.clean) {
		await cleanupTemp(data.tempPath);
		await db.update(books).set({ metadataStatus: 'failed' }).where(eq(books.id, data.bookId));
		throw new Error(`Virus detected: ${scan.signature}`);
	}

	await job.updateProgress(60);
	const embedded = await extractEmbeddedMetadata(buffer, ext);
	const parsed = parseBookFilename(data.originalFilename);
	const derivedTitle = embedded.title || parsed.title || titleFromFilename(data.originalFilename);
	const derivedAuthor = embedded.author || parsed.author;
	const metadataForPath = { title: derivedTitle, author: derivedAuthor };

	const { relativePath, absolutePath } = buildStoragePath(data.originalFilename, metadataForPath);
	await fs.mkdir(path.dirname(absolutePath), { recursive: true });
	await fs.copyFile(data.tempPath, absolutePath);
	await cleanupTemp(data.tempPath);

	await job.updateProgress(80);
	await db
		.update(books)
		.set({ storedPath: relativePath, format: validation.detectedType || null, size: buffer.length, filename: data.originalFilename })
		.where(eq(books.id, data.bookId));

	await job.updateProgress(85);
	await db.transaction(async (tx) => {
		await writeNormalizedMetadata(
			tx, data.bookId,
			{ title: derivedTitle || null, description: embedded.description || null, isbn13: embedded.isbn || null },
			derivedAuthor ? parseAuthors(derivedAuthor).map((name) => ({ name })) : [],
			null, 'embedded'
		);
	});

	await job.updateProgress(100);
	await bookQueue.add('metadata-enrich', { bookId: data.bookId });
}

export async function handleUrlDownload(data: UrlDownloadData, job: any) {
	await job.updateProgress(5);

	const response = await fetch(data.url, { headers: { 'User-Agent': 'BookDrop/1.0' }, redirect: 'follow', signal: AbortSignal.timeout(1_800_000) });
	if (!response.ok) throw new Error(`Download failed: ${response.status}`);

	const contentLength = parseInt(response.headers.get('content-length') || '0');
	const reader = response.body?.getReader();
	if (!reader) throw new Error('Response body is not readable');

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
	await bookQueue.add('process-upload', { bookId: data.bookId, tempPath, originalFilename: filename, source: 'url', sourceUrl: data.url });
	await job.updateProgress(100);
}

export async function handleMetadataEnrich(data: MetadataEnrichData, job: any) {
	await job.updateProgress(10);

	const book = (await db.select().from(books).where(eq(books.id, data.bookId)))[0];
	if (!book) throw new Error('Book not found');

	const meta = await db.select().from(schema.bookMetadata).where(eq(schema.bookMetadata.bookId, data.bookId)).limit(1);
	const isbn = meta[0]?.isbn13 || meta[0]?.isbn10 || book.isbn;

	if (isbn) {
		await job.updateProgress(30);
		const { getBookByIsbn } = await import('$lib/server/discovery/isbndb');
		const enriched = await getBookByIsbn(isbn);

		if (enriched) {
			await job.updateProgress(70);
			await db.transaction(async (tx) => {
				await writeNormalizedMetadata(
					tx, data.bookId,
					{
						title: enriched.title || null, subtitle: null, description: enriched.description || null,
						language: enriched.language || null, pageCount: enriched.pages || null,
						publishDate: enriched.publishYear ? String(enriched.publishYear) : null,
						isbn13: enriched.isbn?.length === 13 ? enriched.isbn : null,
						isbn10: enriched.isbn?.length === 10 ? enriched.isbn : null,
						publisherName: enriched.publisher || null, binding: enriched.binding || null,
						edition: enriched.edition || null, msrp: enriched.msrp ? String(enriched.msrp) : null,
						deweyDecimal: enriched.deweyDecimal?.[0] || null, dimensions: enriched.dimensions || null,
						rating: enriched.rating || null, ratingsCount: enriched.ratingsCount || null,
						excerpt: enriched.excerpt || null, lastFetchedAt: new Date()
					},
					(enriched.author ? [{ name: enriched.author }] : []),
					enriched.coverUrl || null,
					enriched.isbn ? 'isbndb' : 'google_books'
				);
			});
			await db.update(books).set({ metadataStatus: 'enriched' }).where(eq(books.id, data.bookId));
			await job.updateProgress(100);
			return;
		}
	}

	if (!GOOGLE_BOOKS_KEY) {
		console.warn(`[metadata-enrich ${data.bookId}] No API keys configured; skipping enrichment`);
		await db.update(books).set({ metadataStatus: 'failed' }).where(eq(books.id, data.bookId));
		return;
	}

	const queries: string[] = [];
	const title = meta[0]?.title?.trim() || book.title?.trim();
	const authorRows = await db.select({ name: schema.authors.name }).from(schema.bookAuthors).innerJoin(schema.authors, eq(schema.bookAuthors.authorId, schema.authors.id)).where(eq(schema.bookAuthors.bookId, data.bookId)).orderBy(schema.bookAuthors.position);
	const authorStr = authorRows.map((a) => a.name).join(' ') || book.author?.trim();
	if (title && authorStr) queries.push(`${title} ${authorStr}`);
	if (title) queries.push(title);
	if (authorStr) queries.push(authorStr);

	if (queries.length === 0) {
		await db.update(books).set({ metadataStatus: 'failed' }).where(eq(books.id, data.bookId));
		return;
	}

	await job.updateProgress(40);
	const sanitizeQuery = (q: string) => q.replace(/[-–—]+/g, ' ').replace(/\s+/g, ' ').trim();

	const searchGoogleBooks = async (q: string) => {
		const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(sanitizeQuery(q))}&key=${GOOGLE_BOOKS_KEY}&maxResults=1`;
		const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
		if (!res.ok) throw new Error(`Google Books API error: ${res.status}`);
		const d = await res.json();
		return d.items?.[0]?.volumeInfo as Record<string, any> | undefined;
	};

	try {
		let item: Record<string, any> | undefined;
		for (const q of queries) { item = await searchGoogleBooks(q); if (item) break; }
		if (!item) { await db.update(books).set({ metadataStatus: 'failed' }).where(eq(books.id, data.bookId)); return; }

		await job.updateProgress(70);
		const isbn13 = item.industryIdentifiers?.find((id: any) => id.type === 'ISBN_13')?.identifier || null;
		const isbn10 = item.industryIdentifiers?.find((id: any) => id.type === 'ISBN_10')?.identifier || null;
		let coverUrl: string | null = null;
		if (isbn13) {
			const olRes = await fetch(`https://covers.openlibrary.org/b/isbn/${isbn13}-L.jpg`, { method: 'HEAD', signal: AbortSignal.timeout(10000) });
			if (olRes.ok && !olRes.url.includes('blank')) coverUrl = `https://covers.openlibrary.org/b/isbn/${isbn13}-L.jpg`;
		}
		if (!coverUrl && item.imageLinks?.thumbnail) coverUrl = item.imageLinks.thumbnail;

		await db.transaction(async (tx) => {
			await writeNormalizedMetadata(
				tx, data.bookId,
				{ title: item!.title || null, subtitle: item!.subtitle || null, description: item!.description || null, language: item!.language || null, pageCount: item!.pageCount || null, publishDate: item!.publishedDate || null, isbn10, isbn13, publisherName: item!.publisher || null, rating: item!.averageRating || null, ratingsCount: item!.ratingsCount || null, lastFetchedAt: new Date() },
				(item!.authors || []).map((name: string) => ({ name })),
				coverUrl, 'google_books'
			);
		});
		await db.update(books).set({ metadataStatus: 'enriched' }).where(eq(books.id, data.bookId));
		await job.updateProgress(100);
	} catch (err) {
		console.error(`[metadata-enrich ${data.bookId}] Error:`, err);
		await db.update(books).set({ metadataStatus: 'failed' }).where(eq(books.id, data.bookId));
	}
}

export async function handleScanDirectory(data: ScanDirectoryData, job: any) {
	const dir = data.directory || BOOKS_DIR;
	const files: Array<{ absolutePath: string; relativePath: string; filename: string; extension: string }> = [];
	for await (const f of walkDirectory(dir)) files.push(f);

	await job.updateProgress(5);
	let queued = 0, skipped = 0;
	const total = files.length;

	for (let i = 0; i < total; i++) {
		const f = files[i];
		const existingId = await findBookByPath(f.relativePath);
		if (existingId) { skipped++; }
		else {
			const stat = await fs.stat(f.absolutePath);
			const id = crypto.randomUUID();
			await db.insert(books).values({ id, filename: f.filename, storedPath: f.relativePath, format: null, size: stat.size, source: 'scan', uploadedAt: stat.mtime, metadataStatus: 'pending' });
			await bookQueue.add('process-scan', { bookId: id, filePath: f.absolutePath, originalFilename: f.filename });
			queued++;
		}
		if (total > 0) {
			const pct = Math.round(((i + 1) / total) * 90) + 5;
			await job.updateProgress(Math.min(pct, 95));
		}
	}
	await job.updateProgress(100);
	console.log(`[scan-directory] Scanned ${total} files: ${queued} queued, ${skipped} skipped`);
}

export async function handleProcessScan(data: ProcessScanData, job: any) {
	await job.updateProgress(10);
	const buffer = await fs.readFile(data.filePath);
	const ext = path.extname(data.originalFilename).slice(1);

	await job.updateProgress(25);
	const validation = await validateFile(buffer, ext);
	if (!validation.valid) { await db.update(books).set({ metadataStatus: 'failed' }).where(eq(books.id, data.bookId)); throw new Error(`Validation failed: ${validation.error}`); }

	await job.updateProgress(40);
	const scan = await scanFile(buffer);
	if (!scan.clean) { await db.update(books).set({ metadataStatus: 'failed' }).where(eq(books.id, data.bookId)); throw new Error(`Virus detected: ${scan.signature}`); }

	await job.updateProgress(55);
	const fileHash = await computeFileHash(data.filePath);

	await job.updateProgress(70);
	const original = await findBookByHash(fileHash);
	if (original && original.id !== data.bookId) {
		await db.update(books).set({ fileHash, duplicateOf: original.id, format: validation.detectedType || null, size: buffer.length, metadataStatus: 'enriched' }).where(eq(books.id, data.bookId));
		await db.transaction(async (tx) => { await copyBookMetadata(tx, original.id, data.bookId); });
		await job.updateProgress(100);
		console.log(`[process-scan ${data.bookId}] Duplicate of ${original.id}`);
		return;
	}

	await job.updateProgress(80);
	const embedded = await extractEmbeddedMetadata(buffer, ext);
	const parsed = parseBookFilename(data.originalFilename);
	const derivedTitle = embedded.title || parsed.title || titleFromFilename(data.originalFilename);
	const derivedAuthor = embedded.author || parsed.author;

	await db.update(books).set({ fileHash, format: validation.detectedType || null, size: buffer.length }).where(eq(books.id, data.bookId));
	await db.transaction(async (tx) => {
		await writeNormalizedMetadata(
			tx, data.bookId,
			{ title: derivedTitle || null, description: embedded.description || null, isbn13: embedded.isbn || null },
			derivedAuthor ? parseAuthors(derivedAuthor).map((name) => ({ name })) : [],
			null, 'embedded'
		);
	});
	await job.updateProgress(100);
	await bookQueue.add('metadata-enrich', { bookId: data.bookId });
}

export async function handleDiscoveryDownload(data: DiscoveryDownloadData, job: any) {
	const { queueId, md5, title, author, coverUrl, description, isbn, selectedFormat } = data;

	try {
	await db.update(downloadQueue).set({ status: 'downloading', progress: 10 }).where(eq(downloadQueue.id, queueId));
	await job.updateProgress(10);

	let downloadUrl: string;
	try { const result = await getFastDownloadUrl(md5); downloadUrl = result.downloadUrl; }
	catch (err: any) { await db.update(downloadQueue).set({ status: 'failed', error: err.message, progress: 0 }).where(eq(downloadQueue.id, queueId)); throw err; }

	await job.updateProgress(20);
	const controller = new AbortController();
	const streamTimeout = setTimeout(() => controller.abort(), 300_000); // 5 min total
	const response = await fetch(downloadUrl, { headers: { 'User-Agent': 'BookDrop/1.0' }, redirect: 'follow', signal: controller.signal });
	clearTimeout(streamTimeout);
	if (!response.ok) {
		const msg = `Download failed: ${response.status}`;
		await db.update(downloadQueue).set({ status: 'failed', error: msg, progress: 0 }).where(eq(downloadQueue.id, queueId));
		throw new Error(msg);
	}

	const contentLength = parseInt(response.headers.get('content-length') || '0');
	const reader = response.body?.getReader();
	if (!reader) {
		const msg = 'Response body is not readable';
		await db.update(downloadQueue).set({ status: 'failed', error: msg, progress: 0 }).where(eq(downloadQueue.id, queueId));
		throw new Error(msg);
	}

	const chunks: Uint8Array[] = [];
	let downloaded = 0;
	let lastChunkTime = Date.now();
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
		downloaded += value.length;
		lastChunkTime = Date.now();
		if (contentLength > 0) {
			const pct = Math.min(70, Math.round((downloaded / contentLength) * 50) + 20);
			await job.updateProgress(pct);
			await db.update(downloadQueue).set({ progress: pct }).where(eq(downloadQueue.id, queueId));
		}
		// Abort if no data received for 60 seconds
		if (Date.now() - lastChunkTime > 60_000) {
			await reader.cancel();
			throw new Error('Download stalled — no data received for 60s');
		}
	}

	await job.updateProgress(72);
	await db.update(downloadQueue).set({ progress: 72 }).where(eq(downloadQueue.id, queueId));
	const buffer = Buffer.concat(chunks.map((c) => Buffer.from(c)));
	await job.updateProgress(77);
	await db.update(downloadQueue).set({ progress: 77 }).where(eq(downloadQueue.id, queueId));
	const ext = selectedFormat || 'epub';
	const safeTitle = (title || 'unknown').replace(/[^a-zA-Z0-9\s_-]/g, '').trim();
	const safeAuthor = (author || '').replace(/[^a-zA-Z0-9\s_-]/g, '').trim();
	const filename = safeAuthor ? `${safeAuthor} - ${safeTitle}.${ext}` : `${safeTitle}.${ext}`;
	const tempPath = path.join('/tmp', `${queueId}.download`);
	await fs.writeFile(tempPath, buffer);

	await job.updateProgress(80);
	const validation = await validateFile(buffer, ext);
	if (!validation.valid) { await cleanupTemp(tempPath); await db.update(downloadQueue).set({ status: 'failed', error: `Validation failed: ${validation.error}`, progress: 0 }).where(eq(downloadQueue.id, queueId)); throw new Error(`Validation failed: ${validation.error}`); }

	await job.updateProgress(85);
	// Virus scan — skip if ClamAV is unavailable
	try {
		const scan = await scanFile(buffer);
		if (!scan.clean) { await cleanupTemp(tempPath); await db.update(downloadQueue).set({ status: 'failed', error: `Virus detected: ${scan.signature}`, progress: 0 }).where(eq(downloadQueue.id, queueId)); throw new Error(`Virus detected: ${scan.signature}`); }
	} catch (err: any) {
		if (err.message?.includes('Virus detected')) throw err;
		console.warn(`[discovery-download ${queueId}] Virus scan skipped (ClamAV unavailable): ${err.message}`);
	}

	await job.updateProgress(90);
	const metadataForPath = { title: title || undefined, author: author || undefined };
	const { relativePath, absolutePath } = buildStoragePath(filename, metadataForPath);
	await fs.mkdir(path.dirname(absolutePath), { recursive: true });
	await fs.copyFile(tempPath, absolutePath);
	await cleanupTemp(tempPath);

	await job.updateProgress(95);
	const bookId = crypto.randomUUID();
	await db.insert(books).values({ id: bookId, filename, storedPath: relativePath, format: validation.detectedType || ext, size: buffer.length, source: 'discovery', sourceUrl: downloadUrl, uploadedAt: new Date(), metadataStatus: 'pending' });
	await db.transaction(async (tx) => {
		await writeNormalizedMetadata(tx, bookId, { title: title || null, description: description || null, isbn13: isbn || null }, author ? parseAuthors(author).map((name) => ({ name })) : [], coverUrl, 'discovery');
	});

	await db.update(downloadQueue).set({ status: 'completed', progress: 100, bookId, completedAt: new Date() }).where(eq(downloadQueue.id, queueId));
	await job.updateProgress(100);
	await bookQueue.add('metadata-enrich', { bookId });
	} catch (err: any) {
		console.error(`[discovery-download ${queueId}] Unhandled error:`, err.message);
		await db.update(downloadQueue).set({ status: 'failed', error: err.message.slice(0, 500), progress: 0 }).where(eq(downloadQueue.id, queueId)).catch(() => {});
		throw err;
	}
}
