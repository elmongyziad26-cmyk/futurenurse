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

function mounted() {
    const el = document.getElementById('fn-boot');
    if (el) el.classList.add('is-done');
}

async function start() {
    const data = await import('./data');
    if (previewRoute()) {
        const { App } = await import('./App');
        createRoot(document.getElementById('root')!).render(<FileRouter><App /></FileRouter>);
        mounted();
        void data.loadBank().then(() => {
            window.dispatchEvent(new Event('fn:bank'));
            /* a tab that moves off the preview before the bank arrives needs the whole
               app to be built against the loaded data, so it reloads once */
            if (!previewRoute()) {
                try { if (!sessionStorage.getItem('fn.bankReload')) { sessionStorage.setItem('fn.bankReload', '1'); window.location.reload(); } } catch (_e) { /* ignore */ }
            }
        }).catch(() => undefined);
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
