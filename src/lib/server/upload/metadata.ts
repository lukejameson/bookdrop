import JSZip from 'jszip';
import { parseStringPromise } from 'xml2js';
import pdfParse from 'pdf-parse';

export interface ExtractedMetadata {
	title?: string;
	author?: string;
	description?: string;
	isbn?: string;
}

export function parseAuthors(authorString: string | null | undefined): string[] {
	if (!authorString) return [];
	const parts = authorString
		.replace(/\s+and\s+/gi, ',')
		.replace(/\s*&\s*/g, ',')
		.replace(/\s*;\s*/g, ',')
		.replace(/\s*\/\s*/g, ',')
		.split(',');

	const seen = new Set<string>();
	const results: string[] = [];

	for (const part of parts) {
		const name = part.trim().replace(/\s+/g, ' ');
		if (name.length > 1 && !seen.has(name.toLowerCase())) {
			seen.add(name.toLowerCase());
			results.push(name);
		}
	}

	return results;
}

const BOGUS_VALUES = new Set([
	'administrateur',
	'administrator',
	'admin',
	'user',
	'utilisateur',
	'unknown',
	'inconnu',
	'untitled',
	'microsoft',
	'adobe',
	'acrobat'
]);

function cleanMetaValue(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const trimmed = value.trim();
	if (trimmed.length === 0) return undefined;
	if (BOGUS_VALUES.has(trimmed.toLowerCase())) return undefined;
	return trimmed;
}

export function titleFromFilename(filename: string): string | undefined {
	const base = filename.replace(/\.[^/.]+$/, '').trim();
	if (base.length > 2 && /[a-zA-Z]{2,}/.test(base)) {
		return base.replace(/[_]+/g, ' ').replace(/\s+/g, ' ');
	}
	return undefined;
}

export function parseBookFilename(filename: string): { title?: string; author?: string } {
	const base = filename.replace(/\.[^/.]+$/, '').trim();
	// Match "Author - Title", "Author – Title", "Author — Title", "Author _ Title" etc.
	const m = base.match(/^(.+?)[\s_]*[-–—][\s_]*(.+)$/);
	if (m) {
		const author = m[1].trim().replace(/[_]+/g, ' ').replace(/\s+/g, ' ');
		const title = m[2].trim().replace(/[_]+/g, ' ').replace(/\s+/g, ' ');
		if (author.length > 1 && /[a-zA-Z]{2,}/.test(author) && title.length > 1) {
			return { author, title };
		}
	}
	const title = base.replace(/[_]+/g, ' ').replace(/\s+/g, ' ');
	return title.length > 2 ? { title } : {};
}

async function extractEpub(buffer: Buffer): Promise<ExtractedMetadata> {
	try {
		const zip = await JSZip.loadAsync(buffer);
		const containerXml = await zip.file('META-INF/container.xml')?.async('text');
		if (!containerXml) return {};

		const container = await parseStringPromise(containerXml);
		const rootfile = container.container?.rootfiles?.[0]?.rootfile?.[0];
		const opfPath = rootfile?.$?.['full-path'];
		if (!opfPath) return {};

		const opfXml = await zip.file(opfPath)?.async('text');
		if (!opfXml) return {};

		const opf = await parseStringPromise(opfXml);
		const metadata = opf.package?.metadata?.[0];
		if (!metadata) return {};

		const dc = metadata['dc:title'];
		const dcCreator = metadata['dc:creator'];
		const dcDesc = metadata['dc:description'];
		const dcId = metadata['dc:identifier'];

		const result: ExtractedMetadata = {};

		if (dc?.[0]?._) result.title = cleanMetaValue(dc[0]._);
		else if (dc?.[0]) result.title = cleanMetaValue(dc[0]);

		if (dcCreator?.[0]?._) result.author = cleanMetaValue(dcCreator[0]._);
		else if (dcCreator?.[0]) result.author = cleanMetaValue(dcCreator[0]);

		if (dcDesc?.[0]?._) result.description = cleanMetaValue(dcDesc[0]._);
		else if (dcDesc?.[0]) result.description = cleanMetaValue(dcDesc[0]);

		if (dcId) {
			for (const id of dcId) {
				const val = id._ || id;
				const scheme = id.$?.['opf:scheme'] || '';
				if (scheme.toLowerCase() === 'isbn' || /^(?:\d[-]?){9}[\dXx]$/.test(val) || /^97[89][-\d]{10,13}$/.test(val)) {
					result.isbn = val.replace(/-/g, '');
					break;
				}
			}
		}

		return result;
	} catch {
		return {};
	}
}

async function extractPdf(buffer: Buffer): Promise<ExtractedMetadata> {
	try {
		const data = await pdfParse(buffer, { max: 1 });
		const info = data.info as Record<string, unknown>;
		return {
			title: cleanMetaValue(info.Title),
			author: cleanMetaValue(info.Author),
		};
	} catch {
		return {};
	}
}

export async function extractEmbeddedMetadata(
	buffer: Buffer,
	ext: string
): Promise<ExtractedMetadata> {
	const lowerExt = ext.toLowerCase();

	if (lowerExt === 'epub') {
		return extractEpub(buffer);
	}

	if (lowerExt === 'pdf') {
		return extractPdf(buffer);
	}

	return {};
}
