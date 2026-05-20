import { fileTypeFromBuffer } from 'file-type';

const ALLOWED_MIME_TYPES = new Set([
	'application/pdf',
	'application/epub+zip',
	'application/zip',
	'application/x-rar-compressed',
	'application/x-cbr',
	'application/rtf',
	'text/plain',
	'text/html'
]);

const ALLOWED_EXTENSIONS = new Set([
	'pdf', 'epub', 'mobi', 'azw3', 'azw', 'prc',
	'cbz', 'cbr', 'cb7', 'cbt',
	'fb2', 'fb3',
	'djvu', 'djv',
	'txt', 'html', 'htm', 'rtf',
	'zip', 'rar', '7z'
]);

function checkCustomMagic(buffer: Buffer, ext: string): string | null {
	const head = buffer.toString('ascii', 0, Math.min(buffer.length, 128));
	const bufStr = buffer.toString('binary', 0, Math.min(buffer.length, 256));

	if (ext === 'mobi' || ext === 'azw' || ext === 'azw3' || ext === 'prc') {
		const offset60 = buffer.toString('ascii', 60, 68);
		if (offset60 === 'BOOKMOBI' || offset60 === 'TEXTH' || offset60 === 'TPZ0') {
			return 'application/x-mobipocket-ebook';
		}
	}

	if (ext === 'fb2' || ext === 'fb3') {
		if (head.startsWith('<?xml') || head.includes('<FictionBook')) {
			return 'application/x-fictionbook+xml';
		}
	}

	if (ext === 'djvu' || ext === 'djv') {
		if (buffer.toString('ascii', 0, 8) === 'AT&TFORM') {
			return 'image/vnd.djvu';
		}
	}

	if (ext === 'rtf') {
		if (head.startsWith('{\\rtf')) {
			return 'application/rtf';
		}
	}

	if (ext === 'txt') {
		// No magic bytes for plain text; extension is the only signal
		if (!buffer.includes(0)) {
			return 'text/plain';
		}
	}

	if (ext === 'html' || ext === 'htm') {
		if (head.toLowerCase().startsWith('<!doctype html') || head.toLowerCase().startsWith('<html')) {
			return 'text/html';
		}
	}

	if (ext === 'cbz' || ext === 'zip') {
		if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4B && buffer[2] === 0x03 && buffer[3] === 0x04) {
			return 'application/zip';
		}
	}

	if (ext === 'cbr' || ext === 'rar') {
		if (buffer.length >= 7 && bufStr.startsWith('Rar!\x1a\x07')) {
			return 'application/x-rar-compressed';
		}
	}

	if (ext === 'cb7' || ext === '7z') {
		if (buffer.length >= 6 && buffer.toString('ascii', 0, 6) === '7z\xBC\xAF\x27\x1C') {
			return 'application/x-7z-compressed';
		}
	}

	return null;
}

export async function validateFile(
	buffer: Buffer,
	ext: string
): Promise<{ valid: boolean; detectedType?: string; error?: string }> {
	const lowerExt = ext.toLowerCase();

	if (!ALLOWED_EXTENSIONS.has(lowerExt)) {
		return { valid: false, error: `Extension .${ext} is not allowed` };
	}

	// Try file-type first
	const ft = await fileTypeFromBuffer(buffer);
	if (ft) {
		if (ALLOWED_MIME_TYPES.has(ft.mime)) {
			return { valid: true, detectedType: ft.mime };
		}
		// Some formats file-type detects as generic zip/rar but we allow for comics
		if (ft.mime === 'application/zip' && (lowerExt === 'cbz' || lowerExt === 'epub' || lowerExt === 'zip')) {
			return { valid: true, detectedType: lowerExt === 'epub' ? 'application/epub+zip' : ft.mime };
		}
		if (ft.mime === 'application/x-rar-compressed' && (lowerExt === 'cbr' || lowerExt === 'rar')) {
			return { valid: true, detectedType: ft.mime };
		}
	}

	// Fallback to custom magic-byte checks
	const custom = checkCustomMagic(buffer, lowerExt);
	if (custom) {
		return { valid: true, detectedType: custom };
	}

	return { valid: false, error: `Could not validate file type for .${ext}` };
}
