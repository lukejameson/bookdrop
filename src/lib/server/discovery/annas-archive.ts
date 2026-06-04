/**
 * Anna's Archive paid-member fast download API client.
 * Endpoint: /dyn/api/fast_download.json?md5={md5}&key={key}
 */

import { env } from '$env/dynamic/private';

const DOMAINS = [
	'annas-archive.gl',
	'annas-archive.org',
	'annas-archive.se',
	'annas-archive.gs',
	'annas-archive.gd',
	'annas-archive.pk',
];

export interface FastDownloadResult {
	downloadUrl: string;
	accountInfo: {
		fastDownloadsRemaining: number;
		fastDownloadsTotal: number;
	};
}

export interface FastDownloadError {
	downloadUrl: null;
	error: string;
}

/**
 * Fetch a fast download URL from Anna's Archive API.
 * Rotates through known domains on failure.
 */
export async function getFastDownloadUrl(
	md5: string,
	pathIndex = 0,
	domainIndex = 0
): Promise<FastDownloadResult> {
	const key = env.ANNAS_KEY;
	if (!key) throw new Error('ANNAS_KEY not configured');

	let lastError: string | undefined;

	for (const domain of DOMAINS) {
		const url = new URL(`https://${domain}/dyn/api/fast_download.json`);
		url.searchParams.set('md5', md5);
		url.searchParams.set('key', key);
		if (pathIndex > 0) url.searchParams.set('path_index', String(pathIndex));
		if (domainIndex > 0) url.searchParams.set('domain_index', String(domainIndex));

		try {
			const res = await fetch(url.toString(), {
				headers: {
					Accept: 'application/json',
					'User-Agent': 'BookDrop/1.0',
				},
				signal: AbortSignal.timeout(30000),
			});

			const data = await res.json().catch(() => ({}));

			if (!res.ok || data.error) {
				const msg = data.error || `HTTP ${res.status}`;
				lastError = `${domain}: ${msg}`;
				continue;
			}

			if (!data.download_url) {
				lastError = `${domain}: No download_url in response`;
				continue;
			}

			return {
				downloadUrl: data.download_url,
				accountInfo: {
					fastDownloadsRemaining: data.account_fast_download_info?.fast_downloads_remaining ?? 0,
					fastDownloadsTotal: data.account_fast_download_info?.fast_downloads_total ?? 0,
				},
			};
		} catch (err: any) {
			lastError = `${domain}: ${err.message}`;
		}
	}

	throw new Error(`All Anna's Archive mirrors failed. Last error: ${lastError}`);
}
