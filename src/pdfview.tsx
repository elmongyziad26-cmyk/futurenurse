/* A PDF read inside the site.

   PDF.js draws each page into a canvas. Canvas works the same on iOS Safari, Android
   Chrome and a desktop browser, which is why this is not an <iframe>: iOS Safari shows
   only the first page of a PDF in an iframe, and some Android browsers download instead
   of rendering. PDF.js is bundled with the site, so nothing is fetched from a CDN. */
import React from 'react';
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

export function PdfView({ url, page, onPages, onError }: {
    url: string; page: number;
    onPages?: (n: number) => void; onError?: (m: string) => void;
}) {
    const box = React.useRef<HTMLDivElement | null>(null);
    const canvas = React.useRef<HTMLCanvasElement | null>(null);
    const [doc, setDoc] = React.useState<PDFDocumentProxy | null>(null);

    React.useEffect(() => {
        let gone = false;
        const task = pdfjs.getDocument({ url });
        setDoc(null);
        task.promise.then((d) => {
            if (gone) { d.destroy(); return; }
            setDoc(d);
            onPages?.(d.numPages);
        }).catch(() => {
            if (!gone) onError?.('The PDF did not open. Check the connection and try again.');
        });
        return () => { gone = true; task.destroy(); };
    }, [url]);

    React.useEffect(() => {
        if (!doc) return undefined;
        let gone = false;
        let render: RenderTask | null = null;
        doc.getPage(page).then((p) => {
            const el = canvas.current;
            const holder = box.current;
            if (gone || !el || !holder) return;
            const width = holder.clientWidth || 320;
            const base = p.getViewport({ scale: 1 });
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const vp = p.getViewport({ scale: (width / base.width) * dpr });
            el.width = Math.round(vp.width);
            el.height = Math.round(vp.height);
            el.style.width = '100%';
            el.style.height = 'auto';
            const ctx = el.getContext('2d');
            if (!ctx) return;
            render = p.render({ canvasContext: ctx, viewport: vp });
            render.promise.catch(() => undefined);
        }).catch(() => {
            if (!gone) onError?.('That page did not open. Try the next one.');
        });
        return () => { gone = true; if (render) render.cancel(); };
    }, [doc, page]);

    return <div className="fn-pdfbox" ref={box}>
        <canvas className="fn-pdfcanvas" ref={canvas} aria-label={`Page ${page}`} />
        {doc ? null : <p className="fn-tools-count fn-pdfloading">Opening the PDF...</p>}
    </div>;
}
