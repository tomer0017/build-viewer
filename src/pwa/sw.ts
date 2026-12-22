/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (PrecacheEntry | string)[] };

/**
 * Keeps the app itself on the device, so it opens without a connection. Plans
 * are not here: they live in IndexedDB, which no version of this file touches.
 */
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { allowlist: [/^\/$/, /^\/view\//] }));

// Character maps for drawings in East Asian languages: a megabyte and a half that most people never need.
registerRoute(({ url, sameOrigin }) => sameOrigin && /^\/vendor\/pdfjs-[^/]+\/cmaps\//.test(url.pathname), new CacheFirst({ cacheName: 'pdf-character-maps' }));

// A new version waits until the person asks for it.
self.addEventListener('message', (event) => { if (event.data === 'switch') void self.skipWaiting(); });
