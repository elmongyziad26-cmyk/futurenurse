/* The free Fundamentals area.

   The content comes from the database (fundamentals_topics and fundamentals_questions) once
   it has been loaded there. Until then, and if the network is down, the same bank shipped in
   src/data/fundamentals.json is used, so the free area is never empty.

   Two shapes are accepted, so a file from whoever writes the questions drops in as it is:

     1. { "topics": [{ id, name, ar }], "questions": [ ... ] }
     2. a bare array of questions, already in teaching order. Topics are then taken from
        the questions themselves, in the order they first appear.

   Each question may use these names (first match wins):
     id:            id | i
     topic:         topic | topicId | subject | t
     difficulty:    difficulty | level | l
     stem:          stem | question | text | s
     options:       options | o
     correct:       correct_index | key | answer | correct | k | correct_letter
     one line why:  why | reason | r
     wrong reasons: wrongs | reasons | n   (array aligned to the options, an array of the
                                            wrong ones only, or an object keyed by letter)
     explanation:   explanation | explanation_en | fullExplanation
     Arabic:        arabic: { stem, options, explanation, wrongs } or explanation_ar / ar

   Everything is normalised into the same question shape the rest of the site already
   renders, so the free area reuses the question card, the option shuffling and the
   explanation blocks without a second copy of any of it. */

import type { BankQ } from './data';

type Any = Record<string, any>;

export type FTopic = { id: string; name: string; ar: string; n: number; easy: number; medium: number; hard: number };

const LETTERS: Record<string, number> = { a: 0, b: 1, c: 2, d: 3 };

function first(o: Any, keys: string[]): any {
    for (let i = 0; i < keys.length; i += 1) {
        const v = o[keys[i]];
        if (v !== undefined && v !== null && v !== '') return v;
    }
    return undefined;
}

function asKey(v: any, n: number): number {
    if (typeof v === 'number' && v >= 0 && v < n) return Math.floor(v);
    if (typeof v === 'string') {
        const s = v.trim().toLowerCase();
        if (LETTERS[s] !== undefined && LETTERS[s] < n) return LETTERS[s];
        const num = Number(s);
        if (!Number.isNaN(num) && num >= 0 && num < n) return Math.floor(num);
    }
    return 0;
}

function asList(v: any): string[] {
    return Array.isArray(v) ? v.map((x) => String(x)) : [];
}

/* One reason per option, aligned to the options. */
function reasonsFor(q: Any, options: string[], k: number, why: string): string[] {
    const out = options.map((_o, i) => (i === k ? why : ''));
    const src = first(q, ['wrongs', 'reasons', 'n']);
    if (Array.isArray(src)) {
        const list = src.map((x) => (typeof x === 'string' ? x : ''));
        if (list.length === options.length) {
            list.forEach((t, i) => { if (i !== k && t) out[i] = t; });
        } else {
            let j = 0;
            options.forEach((_o, i) => { if (i !== k) { out[i] = list[j] || ''; j += 1; } });
        }
    } else if (src && typeof src === 'object') {
        Object.keys(src).forEach((key) => {
            const i = asKey(key, options.length);
            if (i !== k) out[i] = String(src[key]);
        });
    }
    return out;
}

/* the live bank. Replaced in place when the database answers. */
export let FQ: BankQ[] = [];
export let FTOPICS: FTopic[] = [];
let order: FTopic[] = [];
let byId: Record<string, FTopic> = {};
let byName: Record<string, FTopic> = {};
/* The topic id exactly as the questions spell it (asepsis_infection_control), before it is
   turned into a url-safe slug. A question carries the id, not the label, so this is how it
   finds its topic and keeps the readable name instead of showing the raw key. */
let byRaw: Record<string, FTopic> = {};
let source: 'bundled' | 'remote' = 'bundled';

function topicFor(v: any, label?: any): FTopic {
    const s = String(v || '').trim();
    const named = String(label || '').trim();
    if (named) {
        const hit = byRaw[s.toLowerCase()] || byId[s.toLowerCase()] || byName[named.toLowerCase()];
        if (hit) { if (!hit.name || hit.name === hit.id) hit.name = named; return hit; }
        const made: FTopic = { id: s.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: named, ar: '', n: 0, easy: 0, medium: 0, hard: 0 };
        byId[made.id] = made; byName[made.name.toLowerCase()] = made; order.push(made);
        return made;
    }
    const hit = byRaw[s.toLowerCase()] || byId[s.toLowerCase()] || byName[s.toLowerCase()];
    if (hit) return hit;
    const made: FTopic = { id: s.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: s || 'Fundamentals', ar: '', n: 0, easy: 0, medium: 0, hard: 0 };
    byId[made.id] = made; byName[made.name.toLowerCase()] = made; order.push(made);
    return made;
}

function build(raw: unknown): void {
    const src: Any = raw as Any;
    const rawTopics: Any[] = Array.isArray(src) ? [] : (src.topics || []);
    const rawQs: Any[] = Array.isArray(src) ? src : (src.questions || src.q || []);

    order = rawTopics.map((t) => ({
        id: String(t.key || t.id || t.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name: String(t.label || t.name || t.key || t.id || ''),
        ar: String(t.ar || t.label_ar || ''),
        n: 0, easy: 0, medium: 0, hard: 0,
    }));
    byId = {}; byName = {}; byRaw = {};
    order.forEach((t, i) => {
        byId[t.id] = t; byName[t.name.toLowerCase()] = t;
        const raw = String(rawTopics[i] && (rawTopics[i].key || rawTopics[i].id) || '').toLowerCase();
        if (raw) byRaw[raw] = t;
    });

    const list: BankQ[] = [];
    rawQs.forEach((q, idx) => {
        const options = asList(first(q, ['options', 'o']));
        if (!options.length) return;
        const k = asKey(first(q, ['correct_index', 'key', 'answer', 'correct', 'k', 'correct_letter']), options.length);
        const why = String(first(q, ['why', 'reason', 'r']) || '');
        const full = String(first(q, ['explanation', 'explanation_en', 'fullExplanation']) || '');
        const arabic = (first(q, ['arabic']) || {}) as Any;
        const arText = typeof first(q, ['arabic']) === 'string'
            ? String(first(q, ['arabic']))
            : String(first(arabic, ['explanation']) || first(q, ['explanation_ar', 'ar']) || '');
        const topic = topicFor(first(q, ['topic', 'topicId', 'subject', 't']), first(q, ['topic_label', 'topicLabel']));
        const level = String(first(q, ['difficulty', 'level', 'l']) || 'medium').toLowerCase();
        const id = String(first(q, ['id', 'i']) || `f${idx + 1}`);
        list.push({
            i: id,
            t: topic.name,
            l: ['easy', 'medium', 'hard'].indexOf(level) === -1 ? 'medium' : level,
            s: String(first(q, ['stem', 'question', 'text', 's']) || ''),
            o: options,
            k,
            r: why,
            /* the full English explanation when it exists, otherwise the one-line why */
            n: reasonsFor(q, options, k, full || why),
            as: String(first(arabic, ['stem']) || first(q, ['as']) || ''),
            ao: asList(first(arabic, ['options']) || first(q, ['ao'])),
            ar: arText,
            an: asList(first(arabic, ['wrongs']) || first(q, ['an'])),
        });
    });

    list.forEach((q) => {
        const t = byName[q.t.toLowerCase()];
        if (!t) return;
        t.n += 1;
        if (q.l === 'easy') t.easy += 1; else if (q.l === 'hard') t.hard += 1; else t.medium += 1;
    });

    FQ = list;
    FTOPICS = order.filter((t) => t.n > 0);
}

/* The bundled free bank is a file, not part of the script: it is 1.2 MB, and every
   visitor used to download and parse it before seeing anything, including a visitor
   who only opens one premium question. It is fetched only when the database has
   nothing to show, which is the case it exists for. */
let bundledLoaded = false;
export async function loadBundled(): Promise<void> {
    if (bundledLoaded) return;
    try {
        const res = await fetch(new URL('data/fundamentals.json', document.baseURI).href, { cache: 'force-cache' });
        if (!res.ok) return;
        build(await res.json());
        bundledLoaded = true;
        window.dispatchEvent(new Event('fn:fundamentals'));
    } catch (_e) { /* the free area keeps its empty state */ }
}

/* Called when the database answers. Falls back silently to what is already loaded. */
export function setFundamentals(raw: unknown): boolean {
    const before = FQ.length;
    try {
        build(raw);
        if (!FQ.length) { void loadBundled(); return false; }
        source = 'remote';
        return FQ.length !== before || true;
    } catch (_e) {
        void loadBundled();
        return false;
    }
}

export const FCOUNT = () => FQ.length;
export const fundamentalsSource = () => source;
export const topicByName = (name: string) => FTOPICS.find((t) => t.name === name);
export const byTopic = (id: string) => {
    const t = byId[id];
    return t ? FQ.filter((q) => q.t === t.name) : [];
};
export const topicIdByName = (name: string) => (byName[name.toLowerCase()] || { id: '' }).id;
