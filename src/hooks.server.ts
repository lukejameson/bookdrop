import { startWorker } from '$lib/server/queue/worker';
import type { Handle } from '@sveltejs/kit';

// Start BullMQ worker on server boot
startWorker();

export const handle: Handle = async ({ event, resolve }) => {
	return resolve(event);
};
