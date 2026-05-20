import { redirect } from '@sveltejs/kit';
import { validateSession } from '$lib/server/auth/session';
import { env } from '$env/dynamic/private';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ cookies, url }) => {
	const sessionId = cookies.get('session_id');
	const user = sessionId ? validateSession(sessionId) : null;

	const isLoginPage = url.pathname === '/login';

	if (!user && !isLoginPage) {
		throw redirect(302, '/login');
	}

	if (user && isLoginPage) {
		throw redirect(302, '/');
	}

	return { user, zlibraryEnabled: env.ZLIBRARY_ENABLED === 'true' };
};
