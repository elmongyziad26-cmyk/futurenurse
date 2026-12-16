/* The free Fundamentals area.

   Its content lives in src/data/fundamentals.json, apart from the premium bank, so the
   fundamentals set can be replaced wholesale when the full bank of questions arrives.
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
     correct:       key | answer | correct | k        (index 0-3, or "A"-"D")
     one line why:  why | reason | r
     wrong reasons: wrongs | reasons | n   (array aligned to the options, an array of the
                                            wrong ones only, or an object keyed by letter)
     explanation:   explanation | fullExplanation
     Arabic:        arabic: { stem, options, explanation, wrongs } or arabic/ar as a string

   Everything is normalised into the same question shape the rest of the site already
   renders, so the free area reuses the question card, the option shuffling and the
   explanation blocks without a second copy of any of it. */

import raw from './data/fundamentals.json';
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

const src: Any = raw as Any;
const rawTopics: Any[] = Array.isArray(src) ? [] : (src.topics || []);
const rawQs: Any[] = Array.isArray(src) ? src : (src.questions || src.q || []);

const order: FTopic[] = rawTopics.map((t) => ({
    id: String(t.key || t.id || t.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name: String(t.label || t.name || t.key || t.id || ''),
    ar: String(t.ar || ''),
    n: 0, easy: 0, medium: 0, hard: 0,
}));

const byId: Record<string, FTopic> = {};
const byName: Record<string, FTopic> = {};
order.forEach((t) => { byId[t.id] = t; byName[t.name.toLowerCase()] = t; });

function topicFor(v: any, label?: any): FTopic {
    const s = String(v || '').trim();
    const named = String(label || '').trim();
    if (named) {
        const hit = byId[s.toLowerCase()] || byName[named.toLowerCase()];
        if (hit) { if (!hit.name || hit.name === hit.id) hit.name = named; return hit; }
        const made: FTopic = { id: s.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: named, ar: '', n: 0, easy: 0, medium: 0, hard: 0 };
        byId[made.id] = made; byName[made.name.toLowerCase()] = made; order.push(made);
        return made;
    }
    const hit = byId[s.toLowerCase()] || byName[s.toLowerCase()];
    if (hit) return hit;
    const made: FTopic = { id: s.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: s || 'Fundamentals', ar: '', n: 0, easy: 0, medium: 0, hard: 0 };
    byId[made.id] = made; byName[made.name.toLowerCase()] = made; order.push(made);
    return made;
}

export const FQ: BankQ[] = [];

rawQs.forEach((q, idx) => {
    const options = asList(first(q, ['options', 'o']));
    if (!options.length) return;
    const k = asKey(first(q, ['correct_index', 'key', 'answer', 'correct', 'k', 'correct_letter']), options.length);
    const why = String(first(q, ['why', 'reason', 'r']) || '');
    const full = String(first(q, ['explanation', 'explanation_en', 'fullExplanation']) || '');
    const arabic = (first(q, ['arabic']) || {}) as Any;
    const arText = typeof first(q, ['arabic']) === 'string' ? String(first(q, ['arabic'])) : String(first(arabic, ['explanation']) || first(q, ['explanation_ar', 'ar']) || '');
    const topic = topicFor(first(q, ['topic', 'topicId', 'subject', 't']), first(q, ['topic_label', 'topicLabel']));
    const level = String(first(q, ['difficulty', 'level', 'l']) || 'medium').toLowerCase();
    const id = String(first(q, ['id', 'i']) || `f${idx + 1}`);
    FQ.push({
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

FQ.forEach((q) => {
    const t = byName[q.t.toLowerCase()];
    if (!t) return;
    t.n += 1;
    if (q.l === 'easy') t.easy += 1; else if (q.l === 'hard') t.hard += 1; else t.medium += 1;
});

export const FTOPICS: FTopic[] = order.filter((t) => t.n > 0);
export const FCOUNT = FQ.length;
export const topicByName = (name: string) => FTOPICS.find((t) => t.name === name);
export const byTopic = (id: string) => {
    const t = byId[id];
    return t ? FQ.filter((q) => q.t === t.name) : [];
};
