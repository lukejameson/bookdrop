import { db } from '$lib/server/db';
import { sessions } from '$lib/server/db/schema';
import { eq, lt } from 'drizzle-orm';

const SESSION_DAYS = 7;

function expiresAt(): string {
	const d = new Date();
	d.setDate(d.getDate() + SESSION_DAYS);
	return d.toISOString();
}

export function createSession(username: string): string {
	const id = crypto.randomUUID();
	const now = new Date().toISOString();
	db.insert(sessions).values({
		id,
		username,
		createdAt: now,
		expiresAt: expiresAt()
	}).run();
	return id;
}

export function validateSession(sessionId: string): { username: string } | null {
	const row = db.select().from(sessions).where(eq(sessions.id, sessionId)).get();
	if (!row) return null;
	if (new Date(row.expiresAt) < new Date()) {
		db.delete(sessions).where(eq(sessions.id, sessionId)).run();
		return null;
	}
	return { username: row.username };
}

export function destroySession(sessionId: string): void {
	db.delete(sessions).where(eq(sessions.id, sessionId)).run();
}

export function cleanupExpiredSessions(): void {
	const now = new Date().toISOString();
	db.delete(sessions).where(lt(sessions.expiresAt, now)).run();
}
