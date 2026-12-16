import { ADMIN_ROLE } from './flags';
/* Development database: everything is kept in this browser (localStorage, and IndexedDB for video files).
   Every call goes through this one file, so the real backend (see supabase/schema.sql) replaces this file only. */
export type Role = 'student' | 'admin';
export type User = { id: string; first: string; family: string; email: string; salt: string; hash: string; role: Role; premium: boolean; code: string; createdAt: number; premiumAt?: number; demo?: boolean };
export type PremiumCode = { code: string; createdAt: number; usedBy?: string; usedAt?: number };
export type Visit = { t: number; v: string; u?: string; p: string };
export type ExamRec = { d: string; n: number; c: number; sec: number; mode: string };
export type Prog = { m: Record<string, '1' | '2'>; e: ExamRec[] };
export type Note = { id: string; title: string; body: string; premium: boolean; t: number };
export type Video = { id: string; title: string; desc: string; kind: 'link' | 'file'; url?: string; fileName?: string; premium: boolean; t: number };
export type Specialty = { id: string; name: string; ar: string; desc: string; subjects: string[] };
export type Cert = { id: string; uid: string; name: string; t: number; mode: string; c: number; n: number };
export type RawQ = {
    i: string; t: string; l: string; s: string; o: string[]; k: number; r: string; n: string[];
    as?: string; ao?: string[]; ar?: string; an?: string[]; status?: 'draft' | 'published'; custom?: boolean; batch?: string;
};

export const MODE = 'development: data stays in this browser';

const P = 'fn.db.';
function read<T>(name: string, def: T): T {
    try { const raw = window.localStorage.getItem(P + name); if (raw) return JSON.parse(raw) as T; } catch (_e) { /* ignore */ }
    return def;
}
function write(name: string, v: unknown) {
    try { window.localStorage.setItem(P + name, JSON.stringify(v)); } catch (_e) { /* storage blocked: memory only */ memory[name] = v; }
}
const memory: Record<string, unknown> = {};

export const rid = (pre: string) => `${pre}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export function makeCode() {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const pick = () => Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join('');
    return `FN-${pick()}-${pick()}`;
}

/* passwords: salted SHA-256. Fine for a development store; the real backend uses its own auth. */
export async function hashPw(pw: string, salt: string) {
    try {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pw}`));
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch (_e) { return `plain:${salt}:${pw}`; }
}

/* users */
export const users = () => read<User[]>('users', []);
export const saveUsers = (u: User[]) => write('users', u);
export const session = () => read<string | null>('session', null);
export const setSession = (id: string | null) => write('session', id);

export async function createUser(first: string, family: string, email: string, password: string, role: Role = 'student', extra: Partial<User> = {}): Promise<User> {
    const salt = rid('s');
    const u: User = { id: rid('u'), first, family, email: email.trim().toLowerCase(), salt, hash: await hashPw(password, salt), role, premium: role === ADMIN_ROLE, code: makeCode(), createdAt: Date.now(), ...extra };
    saveUsers([...users(), u]);
    return u;
}
export async function checkLogin(email: string, password: string, role?: Role): Promise<User | null> {
    const u = users().find((x) => x.email === email.trim().toLowerCase() && (!role || x.role === role));
    if (!u) return null;
    return (await hashPw(password, u.salt)) === u.hash ? u : null;
}
export function patchUser(id: string, patch: Partial<User>) { saveUsers(users().map((u) => (u.id === id ? { ...u, ...patch } : u))); }

/* premium codes */
export const codes = () => read<PremiumCode[]>('codes', []);
export const saveCodes = (c: PremiumCode[]) => write('codes', c);
export function redeemCode(userId: string, code: string): 'ok' | 'invalid' | 'used' {
    const list = codes(); const c = list.find((x) => x.code === code.trim().toUpperCase());
    if (!c) return 'invalid';
    if (c.usedBy) return 'used';
    saveCodes(list.map((x) => (x === c ? { ...x, usedBy: userId, usedAt: Date.now() } : x)));
    patchUser(userId, { premium: true, premiumAt: Date.now() });
    return 'ok';
}

/* progress */
export const progress = (uid: string) => read<Prog>(`progress.${uid}`, { m: {}, e: [] });
export const saveProgress = (uid: string, p: Prog) => write(`progress.${uid}`, p);

/* visits */
export const visits = () => read<Visit[]>('visits', []);
export function logVisit(v: Visit) { const all = visits(); all.push(v); write('visits', all.slice(-6000)); }
export const visitorId = () => { let v = read<string>('visitor', ''); if (!v) { v = rid('v'); write('visitor', v); } return v; };

/* content */
export const notes = () => read<Note[]>('notes', []);
export const saveNotes = (n: Note[]) => write('notes', n);
export const specialties = () => read<Specialty[]>('specialties', []);
export const saveSpecialties = (s: Specialty[]) => write('specialties', s);
export const customSubjects = () => read<{ n: string; a: string }[]>('subjects', []);
export const saveCustomSubjects = (s: { n: string; a: string }[]) => write('subjects', s);
export const certs = () => read<Cert[]>('certs', []);
export const saveCerts = (c: Cert[]) => write('certs', c);

/* questions: the shipped bank stays as it is; edits, hidden ones and new ones sit on top */
export const edits = () => read<Record<string, Partial<RawQ>>>('qedits', {});
export const saveEdits = (e: Record<string, Partial<RawQ>>) => write('qedits', e);
export const hidden = () => read<string[]>('qhidden', []);
export const saveHidden = (h: string[]) => write('qhidden', h);
export const customQ = () => read<RawQ[]>('qcustom', []);
export const saveCustomQ = (q: RawQ[]) => write('qcustom', q);

/* videos: details in localStorage, uploaded files in IndexedDB */
export const videos = () => read<Video[]>('videos', []);
export const saveVideos = (v: Video[]) => write('videos', v);
function idb(): Promise<IDBDatabase> {
    return new Promise((res, rej) => {
        const r = indexedDB.open('fn-files', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('files'); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
}
export async function putFile(id: string, blob: Blob) { const d = await idb(); await new Promise<void>((res, rej) => { const t = d.transaction('files', 'readwrite'); t.objectStore('files').put(blob, id); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
export async function getFile(id: string): Promise<Blob | undefined> { const d = await idb(); return new Promise((res, rej) => { const q = d.transaction('files').objectStore('files').get(id); q.onsuccess = () => res(q.result as Blob | undefined); q.onerror = () => rej(q.error); }); }
export async function delFile(id: string) { const d = await idb(); await new Promise<void>((res) => { const t = d.transaction('files', 'readwrite'); t.objectStore('files').delete(id); t.oncomplete = () => res(); }); }

/* demo data, clearly marked, so the owner screens can be judged with something in them */
const FIRST = ['Mariam', 'Omar', 'Salma', 'Youssef', 'Nour', 'Karim', 'Hana', 'Ali', 'Farida', 'Tamer', 'Layla', 'Hassan'];
const FAMILY = ['Hassan', 'Mostafa', 'Ibrahim', 'Saleh', 'Fathy', 'Nabil', 'Adel', 'Samir', 'Gaber', 'Kamel', 'Rizk', 'Zaki'];
export async function addDemo(qs: { i: string; t: string; k: number }[]) {
    if (users().some((u) => u.demo)) return;
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const now = Date.now(); const day = 86400000; const vs = visits();
    for (let n = 0; n < FIRST.length; n += 1) {
        const joined = now - Math.floor(rnd() * 13) * day - Math.floor(rnd() * day);
        const u = await createUser(FIRST[n], FAMILY[(n * 5) % FAMILY.length], `demo.${FIRST[n].toLowerCase()}@example.test`, rid('x'), 'student', { demo: true, createdAt: joined, premium: n % 5 === 0, premiumAt: n % 5 === 0 ? joined + day : undefined });
        const m: Record<string, '1' | '2'> = {}; const count = 20 + Math.floor(rnd() * 160); const skill = 0.45 + rnd() * 0.4;
        for (let k = 0; k < count; k += 1) { const q = qs[Math.floor(rnd() * qs.length)]; m[q.i] = rnd() < skill ? '1' : '2'; }
        const ex: ExamRec[] = []; for (let k = 0; k < 1 + Math.floor(rnd() * 3); k += 1) { const nn = [10, 20, 30][Math.floor(rnd() * 3)]; ex.push({ d: new Date(now - Math.floor(rnd() * 10) * day).toISOString().slice(0, 10), n: nn, c: Math.round(nn * (skill - 0.1 + rnd() * 0.2)), sec: nn * 60, mode: 'Mixed' }); }
        saveProgress(u.id, { m, e: ex });
        for (let k = 0; k < 6 + Math.floor(rnd() * 25); k += 1) vs.push({ t: Math.max(joined, now - Math.floor(rnd() * 14 * day)), v: `demo-${n}`, u: u.id, p: ['/', '/bank', '/flashcards', '/exam', '/daily'][Math.floor(rnd() * 5)] });
    }
    for (let k = 0; k < 90; k += 1) vs.push({ t: now - Math.floor(rnd() * 14 * day), v: `demo-anon-${Math.floor(rnd() * 30)}`, p: ['/', '/bank', '/dictionary', '/daily'][Math.floor(rnd() * 4)] });
    write('visits', vs.sort((a, b) => a.t - b.t).slice(-6000));
}
export function clearDemo() {
    const demoIds = users().filter((u) => u.demo).map((u) => u.id);
    saveUsers(users().filter((u) => !u.demo));
    demoIds.forEach((id) => { try { window.localStorage.removeItem(`${P}progress.${id}`); } catch (_e) { /* ignore */ } });
    write('visits', visits().filter((v) => !String(v.v).startsWith('demo-')));
}

/* ── the PDF library: files that go with the videos, free for everyone ── */
export type Pdf = { id: string; title: string; desc: string; subject: string; video: string; path?: string; fileName?: string; t: number };
export const BUILT_IN_PDFS: Pdf[] = [
    { id: 'pdf-cardiac', title: 'Cardiac nursing: 15 questions with answers', desc: 'Fifteen exam-style cardiac questions, each with the answer, the reason it is right and why the others are wrong.', subject: 'Cardiovascular Nursing', video: 'Cardiac nursing walkthrough', path: 'files/cardiac-15-questions.pdf', t: 0 },
    { id: 'pdf-pharm', title: 'Pharmacology: 15 questions with answers', desc: 'Fifteen pharmacology questions with the reasoning for every option, the same questions used in the pharmacology video.', subject: 'Pharmacology', video: 'Pharmacology basics', path: 'files/pharmacology-15-questions.pdf', t: 0 },
    { id: 'pdf-clinical', title: 'Clinical skills: 15 questions with answers', desc: 'Fifteen clinical-skills questions on procedures and safety, with the answer and the reason for every option.', subject: 'Fundamentals of Nursing', video: 'Clinical skills walkthrough', path: 'files/clinical-skills-15-questions.pdf', t: 0 },
];
export const addedPdfs = () => read<Pdf[]>('pdfs', []);
export const saveAddedPdfs = (p: Pdf[]) => write('pdfs', p);
export const allPdfs = () => [...BUILT_IN_PDFS, ...addedPdfs()];
