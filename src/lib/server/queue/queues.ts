import { Queue } from 'bullmq';
import { redisConnection } from './connection';

export const bookQueue = new Queue('book-processing', { connection: redisConnection });

export interface ProcessUploadData {
	bookId: string;
	tempPath: string;
	originalFilename: string;
	source: 'upload' | 'url';
	sourceUrl?: string;
}

export interface UrlDownloadData {
	bookId: string;
	url: string;
}

export interface MetadataEnrichData {
	bookId: string;
}

export interface ZLibDownloadData {
	bookId: string;
	zlibBookId: string;
	bookUrl: string;
	originalFilename: string;
}
