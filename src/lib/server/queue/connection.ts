import { env } from '$env/dynamic/private';

const redisUrl = env.REDIS_URL || 'redis://localhost:6379';
const parsed = new URL(redisUrl);

export const redisConnection = {
	host: parsed.hostname,
	port: parseInt(parsed.port || '6379', 10)
};
