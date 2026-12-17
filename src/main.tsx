import '@fontsource-variable/inter';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { FileRouter } from './files';
import './style.css';

/* Every deploy replaces the built files. A tab that was opened before the deploy can ask
   for a file that no longer exists; instead of a blank page, which reads as being thrown
   out, the page reloads itself once and comes back signed in. */
window.addEventListener('vite:preloadError', () => {
    try {
        if (window.sessionStorage.getItem('fn.reloadedForBuild')) return;
        window.sessionStorage.setItem('fn.reloadedForBuild', '1');
    } catch (_e) { /* storage blocked: reload anyway, once per page life */ }
    window.location.reload();
});

/* The question preview needs no bank, so it paints without waiting for it: the bank
   is fetched after the first paint and the page is re-rendered when it lands. Every
   other route waits for the bank, because a bank screen with no questions is worse
   than a second of the loading screen. */
const previewRoute = () => window.location.hash.indexOf('#/preview') === 0;

/* The splash leaves only when the app is up AND the count has had time to be seen:
   900 ms minimum, and no longer than 1800 ms whatever the connection does. */
function mounted() {
    const el = document.getElementById('fn-boot');
    const start = (window as unknown as { __fnBootAt?: number }).__fnBootAt || Date.now();
    const spent = Date.now() - start;
    const wait = Math.max(0, Math.min(900 - spent, 1800 - spent));
    const leave = () => {
        document.documentElement.classList.add('fn-app-in');
        if (!el) return;
        el.classList.add('is-out');
        window.setTimeout(() => el.classList.add('is-done'), 320);
    };
    if (!el) { document.documentElement.classList.add('fn-app-in'); return; }
    window.setTimeout(leave, wait);
}

async function start() {
    const data = await import('./data');
    if (previewRoute()) {
        const { App } = await import('./App');
        createRoot(document.getElementById('root')!).render(<FileRouter><App /></FileRouter>);
        mounted();
        /* Nothing is prefetched here on purpose: a visitor who only reads the preview
           should not pay for 844 KB of questions they never opened. The bank is fetched
           the moment this tab leaves the preview, and until it lands the loading screen
           is back, because a bank screen with no questions in it is worse than a wait. */
        window.addEventListener('hashchange', () => {
            if (previewRoute() || data.bankReady()) return;
            const boot = document.getElementById('fn-boot');
            if (boot) boot.classList.remove('is-done');
            void data.loadBank().then(() => {
                window.dispatchEvent(new Event('fn:bank'));
                try {
                    if (!sessionStorage.getItem('fn.bankReload')) { sessionStorage.setItem('fn.bankReload', '1'); window.location.reload(); }
                    else { const b = document.getElementById('fn-boot'); if (b) b.classList.add('is-done'); }
                } catch (_e) { /* ignore */ }
            }).catch(() => { const b = document.getElementById('fn-boot'); if (b) b.classList.add('is-done'); });
        });
        return;
    }
    try { await data.loadBank(); } catch (_e) { /* the app shows its own empty state */ }
    const { App } = await import('./App');
    createRoot(document.getElementById('root')!).render(<FileRouter><App /></FileRouter>);
    mounted();
}

void start();

/* the app booted with its files, so the next deploy may reload it once more */
try { window.sessionStorage.removeItem('fn.reloadedForBuild'); } catch (_e) { /* ignore */ }
