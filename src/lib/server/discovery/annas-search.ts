/**
 * Anna's Archive web search scraper.
 * Searches by ISBN (or any query) and extracts MD5s + formats using cheerio.
 * Parsing logic derived from the Annas-API repo by Will6855.
 */

import * as cheerio from 'cheerio';
import { SocksProxyAgent } from 'socks-proxy-agent';
import { env } from '$env/dynamic/private';

const DOMAINS = [
	'annas-archive.gl',
	'annas-archive.org',
	'annas-archive.se',
	'annas-archive.gs',
	'annas-archive.gd',
	'annas-archive.pk',
];

function getFetchOptions(): RequestInit {
	const opts: RequestInit = {
		headers: {
			Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
			'Accept-Language': 'en-US,en;q=0.9',
			'Accept-Encoding': 'gzip, deflate, br',
			'Cache-Control': 'no-cache',
			Pragma: 'no-cache',
			'Upgrade-Insecure-Requests': '1',
			'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
		},
		signal: AbortSignal.timeout(30000),
	};
	if (env.SOCKS_PROXY_URL) {
		const agent = new SocksProxyAgent(env.SOCKS_PROXY_URL);
		// @ts-ignore — undici fetch accepts agent via dispatcher in newer Node, but we cast
		(opts as any).dispatcher = agent;
	}
	return opts;
}

export interface AnnaSearchResult {
	md5: string;
	title: string;
	author: string | null;
	publisher: string | null;
	year: string | null;
	language: string | null;
	extension: string | null;
	filesize: string | null;
	description: string | null;
	cover: string | null;
	filename: string | null;
	bookType: string | null;
	url: string;
}

/**
 * Search Anna's Archive by query (recommended: ISBN:xxx).
 * Returns deduplicated results grouped by MD5.
 */
export async function searchAnnaArchive(query: string): Promise<AnnaSearchResult[]> {
	const encoded = encodeURIComponent(query);
	let lastError: string | undefined;

	for (const domain of DOMAINS) {
		const url = `https://${domain}/search?q=${encoded}`;
		try {
			const res = await fetch(url, getFetchOptions());

			if (!res.ok) {
				lastError = `${domain}: HTTP ${res.status}`;
				continue;
			}

			const html = await res.text();

			// Guard: Cloudflare / bot challenge pages
			if (html.includes('cf-browser-verification') || html.includes('Just a moment') || html.includes('Checking your browser') || html.includes('__cf_chl_jschl_tk__')) {
				lastError = `${domain}: Cloudflare challenge page`;
				continue;
			}

			// Guard: make sure this looks like an AA search page, not an error page
			if (!html.includes('Anna') || (!html.includes('aarecord') && !html.includes('md5/'))) {
				lastError = `${domain}: Unexpected page content`;
				continue;
			}

			const results = parseSearchResults(html, domain);
			console.log(`[annas-search ${domain}] query="${query}" results=${results.length}`);
			if (results.length > 0) return results;
			// Continue to next mirror — empty on one mirror might be a parsing issue
			lastError = `${domain}: 0 results parsed`;
		} catch (err: any) {
			lastError = `${domain}: ${err.message}`;
		}
	}

	// All mirrors exhausted. If every failure was Cloudflare, tell the user.
	if (lastError?.includes('Cloudflare')) {
		throw new Error(
			`Anna's Archive search blocked by Cloudflare. ` +
			`Try setting SOCKS_PROXY_URL in your .env, or check back later.`
		);
	}
	// Otherwise genuine "not found"
	return [];
}

/**
 * Extract significant words from a title for fuzzy matching.
 * Ignores short words and common articles/prepositions.
 */
function significantWords(title: string): string[] {
	const stopWords = new Set(['the', 'and', 'of', 'a', 'an', 'in', 'on', 'at', 'to', 'for', 'with', 'by', 'from']);
	return title
		.toLowerCase()
		.replace(/[^a-z0-9\s]/g, ' ')
		.split(/\s+/)
		.filter(w => w.length > 3 && !stopWords.has(w));
}

/**
 * Check if an AA result title roughly matches the expected book title.
 * Requires at least one significant word overlap to avoid completely wrong books.
 */
function titleMatches(expectedTitle: string | undefined, resultTitle: string): boolean {
	if (!expectedTitle) return true;
	const expected = significantWords(expectedTitle);
	const actual = significantWords(resultTitle);
	if (expected.length === 0) return true;
	// Require at least one significant word in common
	return expected.some(w => actual.includes(w));
}

/**
 * Search Anna's Archive by ISBN, with optional title+author fallback.
 * Tries multiple query variants since AA search doesn't consistently
 * support a prefix syntax. Filters results by title to avoid wrong books.
 */
export async function searchAnnaByIsbn(
	isbn: string,
	expectedTitle?: string,
	fallbackQuery?: string
): Promise<AnnaSearchResult[]> {
	const clean = isbn.replace(/-/g, '');

	// Try raw ISBN first (most reliable)
	const raw = await searchAnnaArchive(clean);
	const matchedRaw = raw.filter(r => titleMatches(expectedTitle, r.title));
	if (matchedRaw.length > 0) return matchedRaw;

	// Fallback: try with isbn: prefix (lowercase)
	const prefixed = await searchAnnaArchive(`isbn:${clean}`);
	const matchedPrefixed = prefixed.filter(r => titleMatches(expectedTitle, r.title));
	if (matchedPrefixed.length > 0) return matchedPrefixed;

	// Fallback: try ISBN: prefix (uppercase)
	const prefixedUpper = await searchAnnaArchive(`ISBN:${clean}`);
	const matchedUpper = prefixedUpper.filter(r => titleMatches(expectedTitle, r.title));
	if (matchedUpper.length > 0) return matchedUpper;

	// If we got results but none matched the title, log it — the ISBN might be wrong
	if (raw.length > 0 || prefixed.length > 0 || prefixedUpper.length > 0) {
		console.warn(`[annas-search] ISBN ${clean}: found ${raw.length + prefixed.length + prefixedUpper.length} results but none matched title "${expectedTitle}"`);
	}

	// Final fallback: search by title+author if provided
	if (fallbackQuery) {
		const fallback = await searchAnnaArchive(fallbackQuery);
		const matchedFallback = fallback.filter(r => titleMatches(expectedTitle, r.title));
		if (matchedFallback.length > 0) return matchedFallback;
	}

	return [];
}

/**
 * Parse AA search HTML into structured results.
 * Based on Annas-API src/scraper/parsers.ts
 */
function parseSearchResults(html: string, domain: string): AnnaSearchResult[] {
	const $ = cheerio.load(html);
	const seen = new Set<string>();
	const results: AnnaSearchResult[] = [];

	// Primary results container (Annas-API selector)
	const $primaryContainer = $('.js-partial-matches-show')
		.closest('.bg-white')
		.siblings('.bg-white')
		.find('.js-aarecord-list-outer')
		.first();

	const $firstOuter = $('.js-aarecord-list-outer').first();
	const container = $primaryContainer.length ? $primaryContainer : $firstOuter;

	const rowSelectors = [
		'div.flex.border-b',
		'.js-aarecord-list-outer > div',
		'[class*="aarecord"]',
		'div.border-b',
	];

	// Try each selector on the specific container first, then whole page
	for (const selector of rowSelectors) {
		if (results.length > 0) break;
		const targets = container.length ? container.find(selector) : $(selector);
		targets.each((_, el) => {
			const result = parseRow($, $(el), domain);
			if (result && !seen.has(result.md5)) {
				seen.add(result.md5);
				results.push(result);
			}
		});
	}

	// Ultimate fallback: find any anchor with /md5/ and walk up to its parent row
	if (results.length === 0) {
		$('a[href^="/md5/"]').each((_, a) => {
			const $row = $(a).closest('div').parent();
			const result = parseRow($, $row, domain);
			if (result && !seen.has(result.md5)) {
				seen.add(result.md5);
				results.push(result);
			}
		});
	}

	return results;
}

function parseRow(
	$: cheerio.CheerioAPI,
	$row: cheerio.Cheerio<any>,
	domain: string
): AnnaSearchResult | null {
	// MD5 from cover link
	const $coverLink = $row.find('a[href^="/md5/"]').first();
	const href = $coverLink.attr('href') || '';
	const md5 = href.replace('/md5/', '').split('?')[0].trim();
	if (!md5 || md5.length !== 32) return null;

	// Cover image
	const $img = $coverLink.find('img').first();
	const imgSrc = $img.attr('src') || '';
	const cover = imgSrc.startsWith('http') ? imgSrc : imgSrc ? `https://${domain}${imgSrc}` : null;

	// Content column
	const $content = $row.find('div.max-w-full').first();
	const filename = $content.find('div.font-mono').first().text().trim() || null;

	// Title
	const $titleLink = $content.find('a.font-semibold[href^="/md5/"]').first();
	const title = $titleLink.text().trim();
	if (!title) return null;

	// Author & Publisher from search links
	let author: string | null = null;
	let publisher: string | null = null;
	let year: string | null = null;

	$content.find('a[href*="/search?q="]').each((_, a) => {
		const $a = $(a);
		if ($a.attr('href')?.includes('/md5/')) return;
		const text = $a.text().trim();
		if (!text) return;
		if (!author) {
			author = text;
		} else if (!publisher) {
			publisher = text;
			const yearMatch = publisher.match(/\b((?:19|20)\d{2})\b/);
			if (yearMatch) {
				year = yearMatch[1];
				publisher = publisher.replace(/[,\s]+(impr\.|cop\.)?\s*\b(?:19|20)\d{2}\b[^,]*/g, '').trim() || null;
			}
		}
	});

	// Description
	const $descDiv = $content.find('div.relative').first().find('div').first();
	const description = $descDiv.length ? $descDiv.text().trim().replace(/\s+/g, ' ') || null : null;

	// Meta line: "French [fr] · EPUB · 0.6MB · 2014 · 📕 Book (fiction) · 🚀/lgli/zlib"
	const $metaLine = $content.find('div.font-semibold.text-sm').first();
	const metaText = $metaLine.text();

	let language: string | null = null;
	let extension: string | null = null;
	let filesize: string | null = null;

	const langMatch = metaText.match(/\[([a-z]{2,5})\]/i);
	if (langMatch) language = langMatch[1].toLowerCase();

	const extMatch = metaText.match(
		/·\s*(pdf|epub|mobi|djvu|fb2|azw3?|cbz|cbr|txt|docx?|zip|rar|7z|html?|rtf|lit|prc|lrf|mht|htmlz|cb7|odt|snb)\s*·/i
	);
	if (extMatch) extension = extMatch[1].toLowerCase();

	const sizeMatch = metaText.match(/(\d+(?:\.\d+)?)\s*(KB|MB|GB)/i);
	if (sizeMatch) filesize = `${sizeMatch[1]} ${sizeMatch[2].toUpperCase()}`;

	if (!year) {
		const yearMatch = metaText.match(/·\s*((?:19|20)\d{2})\s*·/);
		if (yearMatch) year = yearMatch[1];
	}

	const typeMatch = metaText.match(/[📕📘📗📰💬🎶📝🤨]\s*([^·\n]+)/u);
	const bookType = typeMatch ? typeMatch[1].trim() : null;

	return {
		md5,
		title,
		author,
		publisher,
		year,
		language,
		extension,
		filesize,
		description,
		cover,
		filename,
		bookType,
		url: `https://${domain}/md5/${md5}`,
	};
}
