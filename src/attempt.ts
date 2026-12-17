/* One finished quiz or exam, kept only long enough to be printed.

   The PDF is made in the browser from this, so nothing is uploaded and nothing is stored
   on the server. The sheet is a normal page with print rules: the browser shapes the Arabic
   itself, which is why the PDF is produced by printing rather than by drawing text with a
   PDF library. */
import type { BankQ } from './data';

export type AttemptItem = {
    stem: string;
    options: string[];
    chosen: number;          // -1 when the student skipped it
    correct: number;
    why: string;             // the one-line reason for the right answer
    wrongs: string[];        // reasons for the wrong options, aligned to options
    arStem: string;
    arOptions: string[];
    arWhy: string;
    arWrongs: string[];
};

export type Attempt = { title: string; when: number; name: string; items: AttemptItem[] };

const KEY = 'fn.attempt';

export function saveAttempt(a: Attempt) {
    try { window.sessionStorage.setItem(KEY, JSON.stringify(a)); } catch (_e) { /* nothing to do */ }
}

export function loadAttempt(): Attempt | null {
    try {
        const raw = window.sessionStorage.getItem(KEY);
        return raw ? (JSON.parse(raw) as Attempt) : null;
    } catch (_e) { return null; }
}

/* The bank question already holds everything the sheet needs. */
export const itemOf = (q: BankQ, chosen: number): AttemptItem => ({
    stem: q.s,
    options: q.o,
    chosen,
    correct: q.k,
    why: q.r,
    wrongs: q.n || [],
    arStem: q.as || '',
    arOptions: q.ao || [],
    arWhy: q.ar || '',
    arWrongs: q.an || [],
});

/* ── a question set that is half answered ─────────────────
   A dropped connection or a closed tab must not cost the student the questions they have
   already done, and they must never walk back through them. The set lives in local storage
   under its topic, and a set older than a week is dropped so a new one can start. */
export type SavedSet = { idxs: number[]; picks: Record<string, number>; cur: number; done: boolean; at: number };

const WEEK = 7 * 24 * 60 * 60 * 1000;

export function loadSet(key: string): SavedSet | null {
    try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return null;
        const s = JSON.parse(raw) as SavedSet;
        if (!s || !Array.isArray(s.idxs) || s.idxs.length === 0) return null;
        if (!s.at || Date.now() - s.at > WEEK) return null;
        return s;
    } catch (_e) { return null; }
}

export function saveSet(key: string, s: SavedSet) {
    try { window.localStorage.setItem(key, JSON.stringify(s)); } catch (_e) { /* private mode */ }
}

export function clearSet(key: string) {
    try { window.localStorage.removeItem(key); } catch (_e) { /* private mode */ }
}
