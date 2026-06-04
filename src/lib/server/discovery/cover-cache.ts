/**
 * Local filesystem cover image cache with webp conversion.
 * Downloads covers from external URLs, converts to webp, and stores locally.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { env } from '$env/dynamic/private';

const COVERS_DIR = env.COVERS_CACHE_DIR || '/data/covers';

/**
 * Ensure the covers cache directory exists.
 */
export async function ensureCoversDir(): Promise<void> {
	await fs.mkdir(COVERS_DIR, { recursive: true });
}

/**
 * Generate a deterministic filename for a cover URL.
 */
function coverFilename(url: string): string {
	const hash = crypto.createHash('sha256').update(url).digest('hex').slice(0, 16);
	return `${hash}.webp`;
}

/**
 * Check if a cached cover exists.
 */
export async function hasCachedCover(url: string): Promise<boolean> {
	try {
		await fs.access(path.join(COVERS_DIR, coverFilename(url)));
		return true;
	} catch {
		return false;
	}
}

/**
 * Get the local URL path for a cached cover.
 */
export function cachedCoverPath(url: string): string {
	return `/api/cover/${coverFilename(url)}`;
}

/**
 * Download a cover image from a URL, convert to webp, and cache it.
 * Returns the local path to serve the cover.
 */
export async function cacheCover(url: string | undefined): Promise<string | undefined> {
	if (!url) return undefined;

	const filename = coverFilename(url);
	const localPath = path.join(COVERS_DIR, filename);

	try {
		await fs.access(localPath);
		return `/api/cover/${filename}`;
	} catch {
		// not cached yet
	}

	try {
		const res = await fetch(url, {
			headers: { 'User-Agent': 'BookDrop/1.0' },
			signal: AbortSignal.timeout(15000)
		});
		if (!res.ok) {
			console.warn(`[cover-cache] Failed to download cover: ${res.status} ${url}`);
			return undefined;
		}

		const buffer = Buffer.from(await res.arrayBuffer());
		if (buffer.length === 0) return undefined;

		// Convert to webp
		const webpBuffer = await sharp(buffer)
			.webp({ quality: 80, effort: 4 })
			.toBuffer();

		await fs.mkdir(COVERS_DIR, { recursive: true });
		await fs.writeFile(localPath, webpBuffer);

		console.log(`[cover-cache] Cached cover: ${filename} (${url})`);
		return `/api/cover/${filename}`;
	} catch (err: any) {
		console.warn(`[cover-cache] Error caching cover ${url}:`, err.message);
		return undefined;
	}
}

/**
 * Cache multiple covers in parallel.
 */
export async function cacheCovers(urls: (string | undefined)[]): Promise<Map<string, string | undefined>> {
	const results = new Map<string, string | undefined>();
	await Promise.all(
		urls.map(async (url) => {
			if (!url) return;
			const localPath = await cacheCover(url);
			results.set(url, localPath);
		})
	);
	return results;
}
