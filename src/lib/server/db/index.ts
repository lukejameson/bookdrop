import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';
import { env } from '$env/dynamic/private';
import fs from 'node:fs';
import path from 'node:path';

let _db: ReturnType<typeof drizzle> | undefined;

function initDb(): ReturnType<typeof drizzle> {
	if (_db) return _db;
	const dbPath = env.DB_PATH || './data/db.sqlite';
	const dir = path.dirname(dbPath);
	if (!fs.existsSync(dir)) {
		fs.mkdirSync(dir, { recursive: true });
	}
	const client = new Database(dbPath);
	client.pragma('journal_mode = WAL');
	_db = drizzle(client, { schema });
	return _db;
}

export const db = new Proxy({} as ReturnType<typeof drizzle>, {
	get(_, prop) {
		const target = initDb();
		return (target as any)[prop];
	}
});
