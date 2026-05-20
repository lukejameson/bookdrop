import * as cheerio from 'cheerio';
import type { ZLibraryBook, ZLibraryBookDetail, ZLibrarySearchResult } from './types';
import { env } from '$env/dynamic/private';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { SocksProxyAgent } from 'socks-proxy-agent';

const execFileAsync = promisify(execFile);

const BROWSER_USER_AGENT =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const ZLIB_ONION_DOMAIN = 'bookszlibb74ugqojhzhg2a63w5i2atv5bqarulgczawnbmsb6qead.onion';
const ZLIB_ONION_LOGIN = 'loginzlib2vrak5zzpcocc3ouizykn6k5qecgj2tzlnab5wcbqhembyd.onion';

interface CookieJar {
	[key: string]: string;
}

let globalCookies: CookieJar | null = null;

function useTor(): boolean {
	return env.ZLIBRARY_USE_TOR === 'true';
}

function getProxyUrl(): string | undefined {
	if (useTor()) {
		return env.ZLIBRARY_TOR_PROXY || 'socks5h://127.0.0.1:9050';
	}
	return env.ZLIBRARY_PROXY_URL || undefined;
}

function getDomain(): string {
	if (useTor()) {
		return ZLIB_ONION_DOMAIN;
	}
	if (env.ZLIBRARY_PERSONAL_DOMAIN) {
		return env.ZLIBRARY_PERSONAL_DOMAIN.replace(/\/$/, '');
	}
	return (env.ZLIBRARY_DOMAIN || 'z-library.sk').replace(/\/$/, '');
}

function getLoginDomain(): string {
	if (useTor()) {
		return ZLIB_ONION_LOGIN;
	}
	return getDomain();
}

function cookieHeader(jar: CookieJar): string {
	return Object.entries(jar)
		.map(([k, v]) => `${k}=${v}`)
		.join('; ');
}

function parseSetCookie(response: Response): Record<string, string> {
	const cookies: Record<string, string> = {};
	const setCookie = (response.headers as any).getSetCookie?.() || [];
	for (const header of setCookie) {
		const match = header.match(/^([^=]+)=([^;]+)/);
		if (match) cookies[match[1]] = match[2];
	}
	return cookies;
}

function createAgent(): SocksProxyAgent | undefined {
	const proxy = getProxyUrl();
	if (proxy) {
		return new SocksProxyAgent(proxy);
	}
	return undefined;
}

async function zFetch(url: string, init?: RequestInit): Promise<Response> {
	const agent = createAgent();
	if (agent) {
		return fetch(url, { ...init, dispatcher: agent } as any);
	}
	return fetch(url, init);
}

async function postLogin() {
	const email = env.ZLIBRARY_EMAIL;
	const password = env.ZLIBRARY_PASSWORD;
	if (!email || !password) {
		throw new Error('ZLIBRARY_EMAIL and ZLIBRARY_PASSWORD not configured');
	}

	const domain = getDomain();
	const loginDomain = getLoginDomain();
	const loginUrl = useTor()
		? `http://${loginDomain}/rpc.php`
		: `https://${loginDomain}/rpc.php`;

	const body = new URLSearchParams({
		isModal: 'true',
		email,
		password,
		site_mode: 'books',
		action: 'login',
		isSingleLogin: '1',
		redirectUrl: '',
		gg_json_mode: '1'
	});

	const res = await zFetch(loginUrl, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/x-www-form-urlencoded',
			'User-Agent': BROWSER_USER_AGENT,
			Accept: 'application/json, text/javascript, */*; q=0.01',
			'X-Requested-With': 'XMLHttpRequest',
			Origin: useTor() ? `http://${loginDomain}` : `https://${loginDomain}`,
			Referer: useTor() ? `http://${loginDomain}/` : `https://${loginDomain}/`
		},
		body: body.toString(),
		redirect: 'follow'
	});

	const json = (await res.json()) as { response?: { validationError?: string } };
	if (json.response?.validationError) {
		throw new Error(`Z-Library login failed: ${json.response.validationError}`);
	}

	const cookies = parseSetCookie(res);
	if (!cookies.remix_userid || !cookies.remix_userkey) {
		throw new Error('Z-Library login did not return required cookies');
	}

	// For Tor, we need to hit the onion domain with auth cookies to establish session
	if (useTor()) {
		const authUrl = `http://${domain}/?remix_userkey=${cookies.remix_userkey}&remix_userid=${cookies.remix_userid}`;
		const authRes = await zFetch(authUrl, {
			headers: {
				'User-Agent': BROWSER_USER_AGENT,
				Cookie: cookieHeader(cookies)
			},
			redirect: 'follow'
		});
		// Merge any new cookies
		const authCookies = parseSetCookie(authRes);
		Object.assign(cookies, authCookies);
	}

	globalCookies = cookies;
	console.log('[zlibrary] Login successful, cookies:', Object.keys(cookies).join(', '));
	return cookies;
}

async function ensureAuth(): Promise<CookieJar> {
	if (globalCookies?.remix_userid && globalCookies?.remix_userkey) {
		return globalCookies;
	}
	return postLogin();
}

async function curlImpersonate(url: string, cookieStr: string): Promise<string> {
	const candidates = ['curl_chrome120', 'curl_chrome119', 'curl_chrome118', 'curl-impersonate-chrome'];

	for (const bin of candidates) {
		try {
			const { stdout } = await execFileAsync(bin, [
				'-s', '-L',
				'-A', BROWSER_USER_AGENT,
				'-H', `Cookie: ${cookieStr}`,
				'-H', 'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
				'-H', `Referer: https://${getDomain()}/`,
				url
			], { timeout: 30000 });
			console.log(`[zlibrary] curl-impersonate (${bin}) succeeded`);
			return stdout;
		} catch {
			// Try next binary
		}
	}

	throw new Error('curl-impersonate not available');
}

async function authenticatedGet(url: string): Promise<string> {
	const cookies = await ensureAuth();

	// Tor or personal domain — use regular fetch (no Cloudflare)
	if (useTor() || env.ZLIBRARY_PERSONAL_DOMAIN) {
		const res = await zFetch(url, {
			method: 'GET',
			headers: {
				'User-Agent': BROWSER_USER_AGENT,
				Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
				Cookie: cookieHeader(cookies),
				Referer: useTor() ? `http://${getDomain()}/` : `https://${getDomain()}/`
			}
		});
		if (!res.ok) {
			throw new Error(`Z-Library request failed: ${res.status} ${res.statusText}`);
		}
		return res.text();
	}

	// Generic domain — try regular fetch first
	const res = await zFetch(url, {
		method: 'GET',
		headers: {
			'User-Agent': BROWSER_USER_AGENT,
			Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
			'Accept-Language': 'en-US,en;q=0.9',
			'Upgrade-Insecure-Requests': '1',
			'Sec-Fetch-Dest': 'document',
			'Sec-Fetch-Mode': 'navigate',
			'Sec-Fetch-Site': 'same-origin',
			Cookie: cookieHeader(cookies),
			Referer: `https://${getDomain()}/`
		}
	});

	const body = await res.text();

	// Detect Cloudflare/DDoS-Guard challenge
	if (res.status === 503 || body.includes('Checking your browser') || body.includes('cf-browser-verification')) {
		console.warn('[zlibrary] Cloudflare challenge detected on generic domain');

		// Try curl-impersonate first
		try {
			return await curlImpersonate(url, cookieHeader(cookies));
		} catch {
			// curl-impersonate not available
		}

		throw new Error(
			'Z-Library is blocking requests with a Cloudflare challenge. ' +
			'This is likely because your server is in a datacenter/VPS.\n\n' +
			'Fixes (pick one):\n' +
			'1. (Recommended) Install Tor: sudo apt install tor\n' +
			'   Then set ZLIBRARY_USE_TOR=true in .env\n' +
			'2. Set ZLIBRARY_PERSONAL_DOMAIN in .env (get it from singlelogin.me)\n' +
			'3. Install curl-impersonate: https://github.com/lwthiker/curl-impersonate'
		);
	}

	if (res.status === 302 || res.status === 301) {
		globalCookies = null;
		return authenticatedGet(url);
	}

	if (!res.ok) {
		console.error('[zlibrary] Request failed:', res.status, body.slice(0, 500));
		throw new Error(`Z-Library request failed: ${res.status} ${res.statusText}`);
	}

	return body;
}

export async function searchBooks(
	query: string,
	options?: {
		page?: number;
		extensions?: string[];
		languages?: string[];
		count?: number;
	}
): Promise<ZLibrarySearchResult> {
	const domain = getDomain();
	const q = encodeURIComponent(query);
	const protocol = useTor() ? 'http' : 'https';
	let url = `${protocol}://${domain}/s/${q}?`;

	const page = options?.page ?? 1;
	url += `page=${page}`;

	if (options?.extensions?.length) {
		for (const ext of options.extensions) {
			url += `&extensions%5B%5D=${encodeURIComponent(ext.toUpperCase())}`;
		}
	}
	if (options?.languages?.length) {
		for (const lang of options.languages) {
			url += `&languages%5B%5D=${encodeURIComponent(lang.toLowerCase())}`;
		}
	}

	console.log('[zlibrary] Searching:', url);
	const html = await authenticatedGet(url);
	const $ = cheerio.load(html);

	// Check for empty results
	const notFound = $('.notFound, .cBox1').text();
	if (notFound.includes('Nothing has been found') || notFound.includes('On your request nothing has been found')) {
		return { books: [], totalPages: 0, currentPage: page };
	}

	const books: ZLibraryBook[] = [];
	const box = $('#searchResultBox');
	if (!box.length) {
		console.warn('[zlibrary] No searchResultBox found in HTML');
		return { books: [], totalPages: 0, currentPage: page };
	}

	box.find('z-bookcard').each((_i, el) => {
		const $el = $(el);
		const id = $el.attr('id') || '';
		const isbn = $el.attr('isbn') || null;
		const href = $el.attr('href') || '';
		const url = href ? `${protocol}://${domain}${href}` : '';

		const $cover = $el.find('img');
		const cover = $cover.attr('data-src') || $el.find('img').attr('src') || null;

		const name = $el.find('div[slot="title"]').text().trim() || null;
		const publisher = ($el.attr('publisher') || '').trim() || null;

		const authorSlot = $el.find('div[slot="author"]');
		const authors = authorSlot.length
			? authorSlot
					.text()
					.split(';')
					.map((a) => a.trim())
					.filter(Boolean)
			: [];

		const year = ($el.attr('year') || '').trim() || null;
		const language = ($el.attr('language') || '').trim() || null;
		const extension = ($el.attr('extension') || '').trim() || null;
		const size = ($el.attr('filesize') || '').trim() || null;
		const rating = ($el.attr('rating') || '').trim() || null;
		const quality = ($el.attr('quality') || '').trim() || null;

		if (id && name) {
			books.push({ id, isbn, url, cover, name, publisher, authors, year, language, extension, size, rating, quality });
		}
	});

	console.log(`[zlibrary] Found ${books.length} books`);

	// Extract total pages from pager script
	let totalPages = page;
	const pagerScript = $('script')
		.toArray()
		.map((s) => $(s).text())
		.find((t) => t.includes('pagesTotal'));
	if (pagerScript) {
		const match = pagerScript.match(/pagesTotal:\s*(\d+)/);
		if (match) totalPages = parseInt(match[1], 10);
	}

	return { books, totalPages, currentPage: page };
}

export async function getBookDetail(bookId: string): Promise<ZLibraryBookDetail> {
	const domain = getDomain();
	const protocol = useTor() ? 'http' : 'https';
	const url = `${protocol}://${domain}/book/${bookId}`;
	const html = await authenticatedGet(url);
	const $ = cheerio.load(html);

	const wrap = $('.row.cardBooks');
	if (!wrap.length) {
		throw new Error(`Could not parse book detail page for ID ${bookId}`);
	}

	const zcover = $('z-cover');
	const name = zcover.attr('title') || $('h1').first().text().trim() || '';
	const cover = zcover.find('img.image').attr('src') || zcover.find('img').first().attr('src') || null;

	const authors: string[] = [];
	wrap.find('.col-sm-9 a').each((_i, el) => {
		const text = $(el).text().trim();
		if (text) authors.push(text);
	});

	const description = $('#bookDescriptionBox').text().trim() || null;

	const details: Record<string, string> = {};
	$('.bookDetailsBox .property_year, .bookDetailsBox .property_edition, .bookDetailsBox .property_publisher, .bookDetailsBox .property_language').each(
		(_i, el) => {
			const label = $(el).find('.property_label').text().trim().replace(':', '');
			const value = $(el).find('.property_value').text().trim();
			if (label && value) details[label.toLowerCase()] = value;
		}
	);

	let isbn: string | null = null;
	$('.bookDetailsBox .property_isbn').each((_i, el) => {
		const label = $(el).find('.property_label').text().trim();
		const value = $(el).find('.property_value').text().trim();
		if (label.toLowerCase().includes('isbn') && value) {
			isbn = value;
		}
	});

	const catEl = $('.bookDetailsBox .property_categories .property_value');
	const categories = catEl.text().trim() || null;

	const dlBtn = $('.addDownloadedBook');
	const dlHref = dlBtn.attr('href') || '';
	const downloadUrl = dlHref ? `${protocol}://${domain}${dlHref}` : null;

	return {
		id: bookId,
		name,
		isbn,
		url,
		cover,
		publisher: details.publisher || null,
		authors,
		year: details.year || null,
		language: details.language || null,
		extension: null,
		size: null,
		rating: null,
		quality: null,
		description,
		edition: details.edition || null,
		categories,
		downloadUrl
	};
}

export async function downloadBook(
	downloadUrl: string,
	outputPath: string,
	onProgress?: (downloaded: number, total: number) => void | Promise<void>
): Promise<void> {
	const cookies = await ensureAuth();

	const res = await zFetch(downloadUrl, {
		method: 'GET',
		headers: {
			'User-Agent': BROWSER_USER_AGENT,
			Accept: '*/*',
			Cookie: cookieHeader(cookies),
			Referer: useTor() ? `http://${getDomain()}/` : `https://${getDomain()}/`
		},
		redirect: 'follow',
		signal: AbortSignal.timeout(1_800_000)
	});

	if (!res.ok) {
		throw new Error(`Download failed: ${res.status} ${res.statusText}`);
	}

	const fs = await import('node:fs/promises');
	const contentLength = parseInt(res.headers.get('content-length') || '0');
	const reader = res.body?.getReader();

	if (!reader) {
		// Fallback to buffer if streaming isn't available
		const buffer = Buffer.from(await res.arrayBuffer());
		await fs.writeFile(outputPath, buffer);
		return;
	}

	// Stream to file with progress
	const fileHandle = await fs.open(outputPath, 'w');
	try {
		let downloaded = 0;
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			await fileHandle.write(value);
			downloaded += value.length;
			if (onProgress) {
				await onProgress(downloaded, contentLength);
			}
		}
	} finally {
		await fileHandle.close();
	}
}

export function clearAuth() {
	globalCookies = null;
}
