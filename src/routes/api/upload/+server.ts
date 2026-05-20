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
	await fs.writeFile(tempPath, buffer);

	const id = crypto.randomUUID();
	const now = new Date().toISOString();

	db.insert(books).values({
		id,
		filename: file.name,
		storedPath: '',
		format: file.type || null,
		size: buffer.length,
		source: 'upload',
		uploadedAt: now,
		metadataStatus: 'pending'
	}).run();

	const job = await bookQueue.add('process-upload', {
		bookId: id,
		tempPath,
		originalFilename: file.name,
		source: 'upload'
	});

	return json({ id, jobId: job.id });
};
