/* The service worker: it receives a push and shows it, and a tap opens the chat.

   Nothing secret lives here. The push arrives already encrypted by the sender, and this
   file only turns it into a notification and decides where a tap lands. */

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()); });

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
