/// <reference types="@sveltejs/kit" />
import { build, files, version } from '$service-worker';

const CACHE = `bookdrop-cache-${version}`;

const ASSETS = [...build, ...files];

self.addEventListener('install', (event: ExtendableEvent) => {
	event.waitUntil(
		caches.open(CACHE).then((cache) => cache.addAll(ASSETS))
	);
});

self.addEventListener('activate', (event: ExtendableEvent) => {
	event.waitUntil(
		caches.keys().then((keys) =>
			Promise.all(keys.map((key) => key !== CACHE && caches.delete(key)))
		)
	);
});

self.addEventListener('fetch', (event: FetchEvent) => {
	if (event.request.method !== 'GET') return;

	const url = new URL(event.request.url);

	// Only cache requests to our own origin — let external images, APIs, etc. pass through
	if (url.origin !== self.location.origin) return;

	event.respondWith(
		caches.open(CACHE).then(async (cache) => {
			if (ASSETS.includes(url.pathname)) {
				const cached = await cache.match(event.request);
				if (cached) return cached;
			}

			try {
				const response = await fetch(event.request);
				if (response.status === 200) {
					cache.put(event.request, response.clone());
				}
				return response;
			} catch {
				const fallback = await cache.match(event.request);
				return fallback || new Response('Offline', { status: 503 });
			}
		})
	);
});
