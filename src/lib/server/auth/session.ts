import { db } from '$lib/server/db';
import { sessions } from '$lib/server/db/schema';
import { eq, lt } from 'drizzle-orm';

const SESSION_DAYS = 7;

function expiresAt(): Date {
	const d = new Date();
	d.setDate(d.getDate() + SESSION_DAYS);
	return d;
}

export async function createSession(username: string): Promise<string> {
	const id = crypto.randomUUID();
	await db.insert(sessions).values({
		id,
		username,
		createdAt: new Date(),
		expiresAt: expiresAt()
	});
	return id;
}

export async function validateSession(sessionId: string): Promise<{ username: string } | null> {
	const rows = await db.select().from(sessions).where(eq(sessions.id, sessionId));
	const row = rows[0];
	if (!row) return null;
	if (new Date(row.expiresAt) < new Date()) {
		await db.delete(sessions).where(eq(sessions.id, sessionId));
		return null;
	}
	return { username: row.username };
}

export async function destroySession(sessionId: string): Promise<void> {
	await db.delete(sessions).where(eq(sessions.id, sessionId));
}

export async function cleanupExpiredSessions(): Promise<void> {
	await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
}
