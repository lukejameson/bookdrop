import type { RequestEvent } from '@sveltejs/kit';
import { validateSession } from '$lib/server/auth/session';

export async function createContext(event: RequestEvent) {
	const sessionId = event.cookies.get('session_id');
	const user = sessionId ? await validateSession(sessionId) : null;
	return { user };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
