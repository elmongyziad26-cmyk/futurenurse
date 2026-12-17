/* The service worker: it shows pushes, opens the chat when one is tapped, and makes sure a
   new build is never hidden behind an old copy.

   Nothing secret lives here. The push arrives already encrypted by the sender, and this file
   only turns it into a notification and decides where a tap lands.

   The page itself is fetched from the network first, never from a stale cache: a student who
   reloads gets the build that is live now, not the one their browser saw last week. The
   cache is only a fallback for when the phone is offline. */

const VERSION = '20261217231811';
const CACHE = `fn-${VERSION}`;
const SHELL = ['./', './index.html'];

self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        try { const c = await caches.open(CACHE); await c.addAll(SHELL); } catch (_e) { /* first visit offline */ }
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n)));
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    const isPage = req.mode === 'navigate';
    const isBuild = /\/assets\/.*\.(js|css)$/.test(url.pathname);
    if (!isPage && !isBuild) return;
    event.respondWith((async () => {
        try {
            /* no-store: ask the server every time, so a new bundle is picked up at once */
            const fresh = await fetch(req, { cache: 'no-store' });
            if (fresh && fresh.ok) {
                const c = await caches.open(CACHE);
                c.put(req, fresh.clone());
            }
            return fresh;
        } catch (_e) {
            const hit = await caches.match(req);
            if (hit) return hit;
            throw _e;
        }
    })());
});

self.addEventListener('push', (event) => {
    let data = {};
    try { data = event.data ? event.data.json() : {}; } catch (_e) { data = {}; }
    const title = data.title || 'Future Nurse';
    const body = data.body || 'Something new on the site.';
    event.waitUntil(self.registration.showNotification(title, {
        body,
        icon: '/futurenurse/demo/favicon.svg',
        badge: '/futurenurse/demo/favicon.svg',
        tag: data.tag || 'fn-chat',
        data: { url: data.url || './#/chat' },
    }));
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const target = (event.notification.data && event.notification.data.url) || './#/chat';
    event.waitUntil((async () => {
        const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const c of all) {
            if (c.url.indexOf(self.registration.scope) === 0) {
                await c.focus();
                if ('navigate' in c) { try { await c.navigate(target); } catch (_e) { /* older browser */ } }
                return;
            }
        }
        await self.clients.openWindow(target);
    })());
});
