/* Future Nurse: always open the newest build.

   GitHub Pages serves index.html with cache-control max-age=600, so for ten minutes after a
   deploy a normal refresh keeps the old page: the site looks unchanged, or worse, looks broken.
   This worker makes the page itself network-first (the newest HTML whenever the device is
   online, the cached copy only when it is not) while the hashed files under assets/ stay
   cache-first, because their names change with every build.

   Nothing here touches the API calls to the database: only same-origin GET requests for the
   page and its own files are handled. */

const VERSION = 'fn-v2';
const SHELL = VERSION + '-shell';
const ASSETS = VERSION + '-assets';

self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(caches.open(SHELL).then((c) => c.addAll(['./'])).catch(() => undefined));
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter((n) => n.indexOf(VERSION) !== 0).map((n) => caches.delete(n)));
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    /* our own cache-busting fetch below: let it go straight to the network */
    if (url.searchParams.has('_fnv')) return;

    /* the page itself: the network first, every time, so a deploy shows up on the next load */
    if (req.mode === 'navigate') {
        event.respondWith((async () => {
            try {
                /* A plain request can still be answered from the host's own edge cache, which
                   holds the page for ten minutes. A unique query string is a different URL to
                   that cache, so it is always the newest build. The app reads its route from
                   the hash, so the parameter changes nothing for it. */
                const u = new URL(req.url);
                u.searchParams.set('_fnv', String(Date.now()));
                const fresh = await fetch(u.toString(), { cache: 'no-store' });
                const c = await caches.open(SHELL);
                c.put('./', fresh.clone());
                return fresh;
            } catch (_e) {
                const cached = await caches.match('./');
                return cached || Response.error();
            }
        })());
        return;
    }

    /* hashed files: keep them, their names change when their content does */
    if (url.pathname.indexOf('/assets/') !== -1 || /\.(?:js|css|woff2|png|jpg|jpeg|webp|svg)$/.test(url.pathname)) {
        event.respondWith((async () => {
            const hit = await caches.match(req);
            if (hit) return hit;
            const res = await fetch(req);
            if (res && res.ok) { const c = await caches.open(ASSETS); c.put(req, res.clone()); }
            return res;
        })());
    }
});
