/**
 * Generic discovery types — provider-agnostic book metadata.
 * Used by both OpenLibrary and Google Books clients.
 */

export interface DiscoveryBook {
	key: string;
	title: string;
	author?: string;
	isbn?: string;
	coverUrl?: string;
	coverFallbackUrl?: string;
	coverAltUrl?: string;
	publishYear?: number;
	description?: string;
	rating?: number;
	ratingsCount?: number;
	pages?: number;
	subjects?: string[];
	binding?: string;
	edition?: string;
	msrp?: number;
	deweyDecimal?: string[];
	dimensions?: string;
	excerpt?: string;
	publisher?: string;
	language?: string;
	prices?: DiscoveryPrice[];
	otherIsbns?: { isbn: string; binding?: string | undefined }[];
	editions?: DiscoveryEdition[];
	// LLM curation enrichment
	reason?: string;
	curatedBy?: string;
}

export interface DiscoveryEdition {
	key: string;
	isbn?: string;
	coverUrl?: string;
	coverFallbackUrl?: string;
	coverAltUrl?: string;
	publishYear?: number;
	pages?: number;
	binding?: string;
	edition?: string;
}

export interface DiscoveryPrice {
	merchant: string;
	condition: string;
	price: string;
	shipping?: string;
	total: string;
	link: string;
}
