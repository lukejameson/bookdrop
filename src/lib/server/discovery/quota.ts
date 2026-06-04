/**
 * Anna's Archive fast-download quota tracker.
 * Quota: 25 downloads per calendar day.
 */

import { db } from '$lib/server/db';
import { downloadQueue } from '$lib/server/db/schema';
import { eq, gte, sql, and } from 'drizzle-orm';

const DAILY_LIMIT = 25;

function startOfDay(): Date {
	const d = new Date();
	d.setHours(0, 0, 0, 0);
	return d;
}

/**
 * Count how many downloads have been completed today.
 */
export async function getTodaysDownloadCount(): Promise<number> {
	const result = await db
		.select({ count: sql<number>`count(*)` })
		.from(downloadQueue)
		.where(
			and(
				eq(downloadQueue.status, 'completed'),
				gte(downloadQueue.createdAt, startOfDay())
			)
		);
	return result[0]?.count ?? 0;
}

/**
 * Remaining fast downloads for today.
 */
export async function getRemainingDownloads(): Promise<number> {
	const used = await getTodaysDownloadCount();
	return Math.max(0, DAILY_LIMIT - used);
}

/**
 * Is there quota left to queue a new download?
 */
export async function isQuotaAvailable(): Promise<boolean> {
	return (await getRemainingDownloads()) > 0;
}

/**
 * Check quota and throw if exceeded.
 */
export async function assertQuotaAvailable(): Promise<void> {
	if (!(await isQuotaAvailable())) {
		throw new Error(`Daily download quota exceeded (${DAILY_LIMIT}/day). Resets at midnight.`);
	}
}
