import type { RequestHandler } from '@sveltejs/kit';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '$env/dynamic/private';

const COVERS_DIR = env.COVERS_CACHE_DIR || '/data/covers';

export const GET: RequestHandler = async ({ params }) => {
	const filename = params.filename;
	if (!filename || !/^[a-f0-9]+\.webp$/.test(filename)) {
		return new Response('Invalid filename', { status: 400 });
	}

	const filePath = path.join(COVERS_DIR, filename);
	try {
		const buffer = await fs.readFile(filePath);
		return new Response(buffer, {
			headers: {
				'Content-Type': 'image/webp',
				'Cache-Control': 'public, max-age=31536000, immutable'
			}
		});
	} catch {
		return new Response('Not found', { status: 404 });
	}
};
