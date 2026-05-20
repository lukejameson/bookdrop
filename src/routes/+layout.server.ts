import { redirect } from '@sveltejs/kit';
import { validateSession } from '$lib/server/auth/session';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ cookies, url }) => {
	const sessionId = cookies.get('session_id');
	const user = sessionId ? await validateSession(sessionId) : null;

	const isLoginPage = url.pathname === '/login';

	if (!user && !isLoginPage) {
		throw redirect(302, '/login');
	}

	if (user && isLoginPage) {
		throw redirect(302, '/');
	}

	return { user };
};
