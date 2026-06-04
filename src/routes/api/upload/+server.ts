import { json, error } from '@sveltejs/kit';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { db } from '$lib/server/db';
import { books } from '$lib/server/db/schema';
import { bookQueue } from '$lib/server/queue/queues';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const formData = await request.formData();
	const file = formData.get('file');

	if (!(file instanceof File)) {
		error(400, 'No file provided');
	}

	const buffer = Buffer.from(await file.arrayBuffer());
	const tempPath = path.join(os.tmpdir(), `${crypto.randomUUID()}.upload`);
	let id: string;

	try {
		await fs.writeFile(tempPath, buffer);

		id = crypto.randomUUID();

		await db.insert(books).values({
			id,
			filename: file.name,
			storedPath: '',
			format: file.type || null,
			size: buffer.length,
			source: 'upload',
			uploadedAt: new Date(),
			metadataStatus: 'pending'
		});
	} catch (err) {
		await fs.unlink(tempPath).catch(() => {});
		throw error(500, 'Failed to process upload');
	}

	try {
		const job = await bookQueue.add('process-upload', {
			bookId: id,
			tempPath,
			originalFilename: file.name,
			source: 'upload'
		});
		return json({ id, jobId: job.id });
	} catch (err) {
		throw error(500, 'Failed to queue upload for processing');
	}
};
