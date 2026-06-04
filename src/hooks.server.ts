import { startWorker } from '$lib/server/queue/worker';
import { validateSession } from '$lib/server/auth/session';
import type { Handle } from '@sveltejs/kit';

// Start BullMQ worker on server boot
startWorker();

export const handle: Handle = async ({ event, resolve }) => {
	const sessionId = event.cookies.get('session_id');
	event.locals.user = sessionId ? await validateSession(sessionId).catch(() => null) : null;
	return resolve(event);
};
