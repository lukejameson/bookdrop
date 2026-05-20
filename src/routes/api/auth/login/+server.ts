import { json, error } from '@sveltejs/kit';
import { validateCredentials } from '$lib/server/auth/validate';
import { createSession } from '$lib/server/auth/session';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies }) => {
	const { username, password } = await request.json().catch(() => ({}));

	if (typeof username !== 'string' || typeof password !== 'string') {
		error(400, 'Missing credentials');
	}

	if (!validateCredentials(username, password)) {
		error(401, 'Invalid credentials');
	}

	const sessionId = await createSession(username);
	cookies.set('session_id', sessionId, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: process.env.NODE_ENV === 'production',
		maxAge: 60 * 60 * 24 * 7 // 7 days
	});

	return json({ success: true });
};
