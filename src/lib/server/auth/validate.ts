import { env } from '$env/dynamic/private';
import { timingSafeEqual } from 'node:crypto';

const USERNAME = env.AUTH_USERNAME ?? '';
const PASSWORD = env.AUTH_PASSWORD ?? '';

export function validateCredentials(username: string, password: string): boolean {
	const u = Buffer.from(username);
	const p = Buffer.from(password);
	const eu = Buffer.from(USERNAME);
	const ep = Buffer.from(PASSWORD);

	return (
		u.length === eu.length &&
		p.length === ep.length &&
		timingSafeEqual(u, eu) &&
		timingSafeEqual(p, ep)
	);
}
