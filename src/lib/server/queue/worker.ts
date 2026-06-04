import { Worker } from 'bullmq';
import { redisConnection } from './connection';
import type { ProcessUploadData, UrlDownloadData, MetadataEnrichData, ScanDirectoryData, ProcessScanData, DiscoveryDownloadData } from './queues';
import {
	handleProcessUpload,
	handleUrlDownload,
	handleMetadataEnrich,
	handleScanDirectory,
	handleProcessScan,
	handleDiscoveryDownload
} from './handlers';

let worker: Worker | null = null;

type JobData =
	| ProcessUploadData
	| UrlDownloadData
	| MetadataEnrichData
	| ScanDirectoryData
	| ProcessScanData
	| DiscoveryDownloadData;

type JobHandler = (data: any, job: any) => Promise<void>;

const dispatcher: Record<string, JobHandler> = {
	'process-upload': handleProcessUpload,
	'url-download': handleUrlDownload,
	'metadata-enrich': handleMetadataEnrich,
	'scan-directory': handleScanDirectory,
	'process-scan': handleProcessScan,
	'discovery-download': handleDiscoveryDownload
};

export function startWorker(): void {
	if (worker) return;

	console.log('BullMQ worker starting');

	worker = new Worker(
		'book-processing',
		async (job) => {
			const handler = dispatcher[job.name];
			if (!handler) throw new Error(`Unknown job type: ${job.name}`);
			try {
				await handler(job.data, job);
			} catch (err: any) {
				console.error(`Job ${job.id} failed:`, err);
				throw err;
			}
		},
		{ connection: redisConnection, concurrency: 2 }
	);

	worker.on('failed', (job, err) => {
		console.error(`Worker job ${job?.id} failed:`, err);
	});

	console.log('BullMQ worker started');
}
