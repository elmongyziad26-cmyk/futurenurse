import '@fontsource-variable/inter';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { FileRouter } from './files';
import { App } from './App';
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

createRoot(document.getElementById('root')!).render(<FileRouter><App /></FileRouter>);

/* the app booted with its files, so the next deploy may reload it once more */
try { window.sessionStorage.removeItem('fn.reloadedForBuild'); } catch (_e) { /* ignore */ }
