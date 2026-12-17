/* A PDF read inside the site.

   PDF.js draws each page into its own canvas, and the pages sit one under the other in a
   single scrolling column, the way a PDF opens in a browser. Canvas works the same on iOS
   Safari, Android Chrome and a desktop browser, which is why this is not an <iframe>:
   iOS Safari shows only the first page inside an iframe, and some Android browsers
   download instead of rendering. PDF.js is bundled with the site, so nothing comes from a
   CDN.

   Pages are drawn lazily: the first two straight away, the rest when they come near the
   screen, so a ten-page file does not hold up a phone. */
import React from 'react';
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

const DPR = () => Math.min(window.devicePixelRatio || 1, 2);

/* One page: a placeholder with the page's own shape until it is drawn. */
function PdfPage({ doc, n, ratio, onError }: { doc: PDFDocumentProxy; n: number; ratio: number; onError?: (m: string) => void }) {
    const holder = React.useRef<HTMLDivElement | null>(null);
    const canvas = React.useRef<HTMLCanvasElement | null>(null);
    const [near, setNear] = React.useState(n <= 2);
    const [drawn, setDrawn] = React.useState(false);

    /* draw once the page comes near the screen */
    React.useEffect(() => {
        const el = holder.current;
        if (!el || near) return undefined;
        const io = new IntersectionObserver((rows) => {
            if (rows.some((r) => r.isIntersecting)) setNear(true);
        }, { rootMargin: '900px 0px' });
        io.observe(el);
        return () => io.disconnect();
    }, [near]);

    React.useEffect(() => {
        if (!near) return undefined;
        let gone = false;
        let page: PDFPageProxy | null = null;
        doc.getPage(n).then((p) => {
            page = p;
            const el = canvas.current;
            const box = holder.current;
            if (gone || !el || !box) return;
            const width = box.clientWidth || 320;
            const base = p.getViewport({ scale: 1 });
            const vp = p.getViewport({ scale: (width / base.width) * DPR() });
            el.width = Math.round(vp.width);
            el.height = Math.round(vp.height);
            el.style.width = '100%';
            el.style.height = 'auto';
            const ctx = el.getContext('2d');
            if (!ctx) return;
            const task = p.render({ canvasContext: ctx, viewport: vp });
            task.promise.then(() => { if (!gone) setDrawn(true); }).catch(() => undefined);
        }).catch(() => {
            if (!gone) onError?.(`Page ${n} did not open. Scroll on, or reload the page.`);
        });
        return () => { gone = true; try { page?.cleanup(); } catch (_e) { /* nothing to do */ } };
    }, [near, doc, n]);

    return <div className="fn-pdfpage" ref={holder} style={{ aspectRatio: `1 / ${ratio}` }} data-page={n} data-drawn={drawn ? '1' : '0'}>
        <canvas className="fn-pdfcanvas" ref={canvas} aria-label={`Page ${n}`} />
    </div>;
}

export function PdfStack({ url, onPages, onError }: { url: string; onPages?: (n: number) => void; onError?: (m: string) => void }) {
    const [doc, setDoc] = React.useState<PDFDocumentProxy | null>(null);
    const [ratio, setRatio] = React.useState(1.414);

    React.useEffect(() => {
        let gone = false;
        const task = pdfjs.getDocument({ url });
        setDoc(null);
        task.promise.then(async (d) => {
            if (gone) { d.destroy(); return; }
            try {
                const first = await d.getPage(1);
                const vp = first.getViewport({ scale: 1 });
                setRatio(vp.height / vp.width);
                first.cleanup();
            } catch (_e) { /* keep the A4 default */ }
            setDoc(d);
            onPages?.(d.numPages);
        }).catch(() => {
            if (!gone) onError?.('The PDF did not open. Check the connection and try again.');
        });
        return () => { gone = true; task.destroy(); };
    }, [url]);

    if (!doc) return <div className="fn-pdfstack"><p className="fn-tools-count fn-pdfloading">Opening the PDF...</p></div>;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n += 1) pages.push(n);
    return <div className="fn-pdfstack">
        {pages.map((n) => <PdfPage key={n} doc={doc} n={n} ratio={ratio} onError={onError} />)}
    </div>;
}
