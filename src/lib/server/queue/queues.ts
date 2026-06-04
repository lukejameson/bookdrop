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

export interface ScanDirectoryData {
	directory?: string;
}

export interface ProcessScanData {
	bookId: string;
	filePath: string;
	originalFilename: string;
}

export interface DiscoveryDownloadData {
	queueId: string;
	isbn: string;
	md5: string;
	title: string;
	author?: string;
	coverUrl?: string;
	description?: string;
	selectedFormat?: string;
}

