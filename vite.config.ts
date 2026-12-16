import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/* Two builds come out of this one source:
   the public site (no admin code at all) and the founder's admin site.
   ADMIN_BUILD=1 npx vite build   -> the admin build. */
export default defineConfig({
    plugins: [react()],
    base: './',
    define: { __ADMIN__: JSON.stringify(process.env.ADMIN_BUILD === '1') },
});
