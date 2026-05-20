import { json } from '@sveltejs/kit';
import { destroySession } from '$lib/server/auth/session';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ cookies }) => {
	const sessionId = cookies.get('session_id');
	if (sessionId) {
		await destroySession(sessionId);
	}
	cookies.delete('session_id', { path: '/' });
	return json({ success: true });
};
