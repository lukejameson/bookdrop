import { json, error } from '@sveltejs/kit';
import { bookQueue } from '$lib/server/queue/queues';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params }) => {
	const jobId = params.id;
	if (!jobId) error(400, 'Missing job ID');

	const job = await bookQueue.getJob(jobId);
	if (!job) error(404, 'Job not found');

	return json({
		id: job.id,
		name: job.name,
		progress: job.progress || 0,
		state: await job.getState(),
		failedReason: job.failedReason
	});
};
