/**
 * ISBNdb API v2 client — the sole metadata source for BookDrop discovery.
 * Auth via ISBNDB_API_KEY in Authorization header.
 *
 * Spec: isbndb.json (OpenAPI 3.0, v2.7.0)
 * Base: https://api2.isbndb.com
 */

import { env } from '$env/dynamic/private';
import type { DiscoveryBook, DiscoveryEdition, DiscoveryPrice } from './types';

const API_KEY = env.ISBNDB_API_KEY;
const BASE = 'https://api2.isbndb.com';

// ── Helpers ──────────────────────────────────────────────

function headers(): Record<string, string> {
	if (!API_KEY) throw new Error('ISBNDB_API_KEY not configured');
	return { Authorization: API_KEY, Accept: 'application/json', 'Content-Type': 'application/json' };
}

export function isConfigured(): boolean {
	return !!API_KEY;
}

/** Format ISBN (strip dashes, normalize) */
export function cleanIsbn(isbn: string): string {
	return isbn.replace(/-/g, '').trim();
}

// ── API response types matching the spec ───────────────

interface IsbnDbBook {
	title: string;
	title_long?: string;
	isbn?: string;           // deprecated, use isbn13
	isbn13: string;
	isbn10?: string | null;
	dewey_decimal?: string[] | null;
	binding?: string | null;
	publisher?: string | null;
	language?: string | null;
	date_published: string;
	edition?: string | null;
	pages?: number | null;
	dimensions?: string | null;
	image?: string | null;
	image_original?: string | null;
	msrp?: number | null;
	excerpt?: string | null;
	synopsis?: string | null;
	authors?: string[] | null;
	subjects?: string[] | null;
	prices?: IsbnDbPrice[] | null;
	other_isbns?: { isbn: string; binding: string }[] | null;
}

interface IsbnDbPrice {
	condition: string;
	merchant: string;
	merchant_logo: string;
	merchant_logo_offset: { x: string; y: string };
	shipping: string;
	price: string;
	total: string;
	link: string;
}

interface ListResponse {
	total: number;
	data: IsbnDbBook[];
	requested?: number | null;
}

interface AuthorResponse {
	author: string;
	name: string;
	books: IsbnDbBook[];
	total: number;
	page: number;
	page_size: number;
}

interface SubjectResponse {
	subject: string;
	name: string;
	books: IsbnDbBook[];
	total: number;
	page: number;
	page_size: number;
}

interface PublisherResponse {
	name: string;
	books: IsbnDbBook[];
	total: number;
	page: number;
	page_size: number;
}

// ── Mapping ────────────────────────────────────────────

function mapBook(raw: IsbnDbBook): DiscoveryBook {
	const yearMatch = raw.date_published?.match(/\b(19|20)\d{2}\b/);
	const editions: DiscoveryEdition[] | undefined = raw.other_isbns?.map((o) => ({
		key: `isbndb:${o.isbn}`,
		isbn: o.isbn,
		binding: o.binding
	}));

	return {
		key: `isbndb:${raw.isbn13}`,
		title: raw.title,
		author: raw.authors?.[0],
		isbn: raw.isbn13,
		coverUrl: raw.image || undefined,
		coverFallbackUrl: raw.image_original || undefined,
		publishYear: yearMatch ? parseInt(yearMatch[0], 10) : undefined,
		description: raw.synopsis || raw.excerpt || undefined,
		rating: undefined,
		ratingsCount: undefined,
		pages: raw.pages || undefined,
		subjects: raw.subjects?.slice(0, 8),
		binding: raw.binding || undefined,
		edition: raw.edition || undefined,
		msrp: raw.msrp || undefined,
		deweyDecimal: raw.dewey_decimal || undefined,
		dimensions: raw.dimensions || undefined,
		excerpt: raw.excerpt || undefined,
		publisher: raw.publisher || undefined,
		language: raw.language || undefined,
		prices: raw.prices?.map((p) => ({
			merchant: p.merchant,
			condition: p.condition,
			price: p.price,
			shipping: p.shipping,
			total: p.total,
			link: p.link
		})),
		otherIsbns: raw.other_isbns?.map((o) => ({
			isbn: o.isbn,
			binding: o.binding || undefined
		})),
		editions
	};
}

// ── Deduplication ──────────────────────────────────────

export function deduplicateBooks(books: DiscoveryBook[]): DiscoveryBook[] {
	const seen = new Map<string, DiscoveryBook>();
	for (const b of books) {
		const key = `${(b.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')}|${(b.author || '').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
		if (!seen.has(key)) seen.set(key, b);
		else {
			const existing = seen.get(key)!;
			if ((b.coverUrl && !existing.coverUrl) || (b.description?.length ?? 0) > (existing.description?.length ?? 0)) {
				seen.set(key, b);
			}
		}
	}
	return [...seen.values()];
}

export function sortByCover(books: DiscoveryBook[]): DiscoveryBook[] {
	return [...books].sort((a, b) => (a.coverUrl ? 1 : 0) - (b.coverUrl ? 1 : 0)).reverse();
}

// ── API: Quota ─────────────────────────────────────────

export async function getQuota(): Promise<{ total: number; spent: number; left: number } | null> {
	if (!API_KEY) return null;
	try {
		const res = await fetch(`${BASE}/key`, { headers: headers(), signal: AbortSignal.timeout(10000) });
		if (!res.ok) return null;
		const data = await res.json() as { plan_limit: { total: number; spent: number; left: number } };
		return data.plan_limit;
	} catch { return null; }
}

// ── API: Book by ISBN ──────────────────────────────────

export async function getBookByIsbn(isbn: string, withPrices = false): Promise<DiscoveryBook | null> {
	if (!API_KEY) return null;
	const url = `${BASE}/book/${cleanIsbn(isbn)}${withPrices ? '?with_prices=true' : ''}`;
	try {
		const res = await fetch(url, { headers: headers(), signal: AbortSignal.timeout(15000) });
		if (res.status === 404) return null;
		if (!res.ok) return null;
		const data = await res.json() as { book: IsbnDbBook };
		return data.book ? mapBook(data.book) : null;
	} catch { return null; }
}

// ── API: Batch ISBNs ───────────────────────────────────

export async function getBooksByIsbns(isbns: string[]): Promise<DiscoveryBook[]> {
	if (!API_KEY || isbns.length === 0) return [];
	const results: DiscoveryBook[] = [];
	const cleaned = [...new Set(isbns.map(cleanIsbn))].filter(Boolean);

	for (let i = 0; i < cleaned.length; i += 100) {
		const batch = cleaned.slice(i, i + 100);
		try {
			const res = await fetch(`${BASE}/books`, {
				method: 'POST',
				headers: headers(),
				body: JSON.stringify({ isbns: batch }),
				signal: AbortSignal.timeout(30000)
			});
			if (!res.ok) continue;
			const raw = await res.json() as any;
			const arr: any[] = raw.data || raw.books || [];
			for (const book of arr) results.push(mapBook(book));
		} catch { /* batch failed, skip */ }
	}
	return results;
}

// ── API: Search ────────────────────────────────────────

export interface SearchOptions {
	column?: 'title' | 'author' | 'date_published' | 'subjects';
	year?: number;
	edition?: number;
	language?: string;
	page?: number;
	pageSize?: number;
	publishedFrom?: string;
	publishedTo?: string;
	shouldMatchAll?: boolean;
}

export async function searchBooks(query: string, options: SearchOptions = {}): Promise<{ books: DiscoveryBook[]; total: number }> {
	if (!API_KEY) {
		console.warn('[isbndb] search skipped — no API key configured');
		return { books: [], total: 0 };
	}
	const url = new URL(`${BASE}/books/${encodeURIComponent(query)}`);
	// Always set page — some API behaviour without explicit page is unreliable
	url.searchParams.set('page', String(options.page ?? 1));
	if (options.column) url.searchParams.set('column', options.column);
	if (options.year) url.searchParams.set('year', String(options.year));
	if (options.edition) url.searchParams.set('edition', String(options.edition));
	if (options.language) url.searchParams.set('language', options.language);
	if (options.page) url.searchParams.set('page', String(options.page));
	if (options.pageSize) url.searchParams.set('pageSize', String(Math.min(options.pageSize, 1000)));
	if (options.publishedFrom) url.searchParams.set('publishedFrom', options.publishedFrom);
	if (options.publishedTo) url.searchParams.set('publishedTo', options.publishedTo);
	if (options.shouldMatchAll) url.searchParams.set('shouldMatchAll', 'true');

	const urlStr = url.toString();

	try {
		const res = await fetch(urlStr, { headers: headers(), signal: AbortSignal.timeout(15000) });
		console.log(`[isbndb] search "${query}" → status ${res.status}`);
		if (!res.ok) {
			const body = await res.text().catch(() => '');
			console.warn(`[isbndb] search failed: ${res.status} — ${body.slice(0, 200)}`);
			return { books: [], total: 0 };
		}
		const raw = await res.json() as any;
		// API returns "books" not "data" for this endpoint
		const arr: any[] = raw.books || raw.data || [];
		console.log(`[isbndb] search "${query}" → ${raw.total} total, ${arr.length} returned`);
		return { books: arr.map(mapBook), total: raw.total || 0 };
	} catch (err: any) {
		console.warn(`[isbndb] search error for "${query}": ${err.message}`);
		return { books: [], total: 0 };
	}
}

// ── API: Browse ────────────────────────────────────────

interface BrowseParams {
	language?: string;
	page?: number;
	pageSize?: number;
	publishedFrom?: string;
	publishedTo?: string;
}

function buildBrowseUrl(path: string, params: BrowseParams): string {
	const url = new URL(`${BASE}${path}`);
	if (params.language) url.searchParams.set('language', params.language);
	if (params.page) url.searchParams.set('page', String(params.page));
	if (params.pageSize) url.searchParams.set('pageSize', String(Math.min(params.pageSize, 1000)));
	if (params.publishedFrom) url.searchParams.set('publishedFrom', params.publishedFrom);
	if (params.publishedTo) url.searchParams.set('publishedTo', params.publishedTo);
	return url.toString();
}

export async function browseAuthor(name: string, params: BrowseParams = {}): Promise<{ books: DiscoveryBook[]; total: number } | null> {
	if (!API_KEY) return null;
	try {
		const res = await fetch(buildBrowseUrl(`/author/${encodeURIComponent(name)}`, params), {
			headers: headers(), signal: AbortSignal.timeout(15000)
		});
		if (!res.ok) return null;
		const data = await res.json() as AuthorResponse;
		return { books: (data.books || []).map(mapBook), total: data.total };
	} catch { return null; }
}

export async function browseSubject(name: string, params: BrowseParams = {}): Promise<{ books: DiscoveryBook[]; total: number } | null> {
	if (!API_KEY) return null;
	try {
		const res = await fetch(buildBrowseUrl(`/subject/${encodeURIComponent(name)}`, params), {
			headers: headers(), signal: AbortSignal.timeout(15000)
		});
		if (!res.ok) return null;
		const data = await res.json() as SubjectResponse;
		return { books: (data.books || []).map(mapBook), total: data.total };
	} catch { return null; }
}

export async function browsePublisher(name: string, params: BrowseParams = {}): Promise<{ books: DiscoveryBook[]; total: number } | null> {
	if (!API_KEY) return null;
	try {
		const res = await fetch(buildBrowseUrl(`/publisher/${encodeURIComponent(name)}`, params), {
			headers: headers(), signal: AbortSignal.timeout(15000)
		});
		if (!res.ok) return null;
		const data = await res.json() as PublisherResponse;
		return { books: (data.books || []).map(mapBook), total: data.total };
	} catch { return null; }
}
