import { ADMIN_ROLE } from './flags';
import { REMOTE } from './config';
import * as remote from './remote';

/* REMOTE says which store is in use. 'local' is the browser store below; 'remote' is the
   Supabase project (see src/config.ts and src/remote.ts). The functions in this file keep
   the same names and shapes either way, so no screen has to know the difference.
   In remote mode this file is a cache: it mirrors the signed-in student's rows into the
   browser store so every screen can keep reading synchronously, and writes go through to
   the database in the background. */
export { REMOTE };
/* Development database: everything is kept in this browser (localStorage, and IndexedDB for video files).
   Every call goes through this one file, so the real backend (see supabase/schema.sql) replaces this file only. */
export type Role = 'student' | 'admin';
export type User = { id: string; first: string; family: string; email: string; salt: string; hash: string; role: Role; premium: boolean; code: string; createdAt: number; premiumAt?: number; premiumUntil?: number; premiumSource?: 'code' | 'admin'; demo?: boolean; mustChangePw?: boolean };
export type PremiumCode = { code: string; createdAt: number; usedBy?: string; usedAt?: number; revoked?: boolean };
export type PremiumRequest = { id: string; userId: string; email: string; note: string; status: 'new' | 'done'; code: string; createdAt: number; handledAt?: number };
export type Visit = { t: number; v: string; u?: string; p: string };
export type ExamRec = { d: string; n: number; c: number; sec: number; mode: string };
export type Prog = { m: Record<string, '1' | '2'>; e: ExamRec[]; c?: Record<string, number> };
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

function mirrorUser(u: User) {
    saveUsers([...users().filter((x) => x.id !== u.id), u]);
}

export async function createUser(first: string, family: string, email: string, password: string, role: Role = 'student', extra: Partial<User> = {}): Promise<User> {
    if (REMOTE) {
        const r = await remote.signUp(first, family, email, password);
        if (!r.user) throw new Error(r.error || 'Could not create the account.');
        mirrorUser(r.user);
        return r.user;
    }
    const salt = rid('s');
    const u: User = { id: rid('u'), first, family, email: email.trim().toLowerCase(), salt, hash: await hashPw(password, salt), role, premium: role === ADMIN_ROLE, code: makeCode(), createdAt: Date.now(), ...extra };
    saveUsers([...users(), u]);
    return u;
}
export async function checkLogin(email: string, password: string, role?: Role): Promise<User | null> {
    if (REMOTE) {
        const r = await remote.signIn(email, password);
        if (!r.user) throw new Error(r.error || 'Wrong email or password.');
        mirrorUser(r.user);
        return r.user;
    }
    const u = users().find((x) => x.email === email.trim().toLowerCase() && (!role || x.role === role));
    if (!u) return null;
    return (await hashPw(password, u.salt)) === u.hash ? u : null;
}

/* Bring a live Supabase session back after a reload, and fill the browser cache. */
export async function resumeRemote(): Promise<User | null> {
    if (!REMOTE) return null;
    if (!(await remote.hasSession())) return null;
    const u = await remote.currentProfile();
    if (u) { mirrorUser(u); setSession(u.id); }
    return u;
}

/* A forgotten password: the request, the return leg, and the new password itself. */
export async function requestReset(email: string): Promise<string | null> {
    if (!REMOTE) return 'Password reset needs the online database.';
    return remote.requestReset(email);
}

export async function setNewPassword(pw: string): Promise<string | null> {
    if (!REMOTE) return 'Password reset needs the online database.';
    return remote.setNewPassword(pw);
}

/* True when the site was opened from a recovery link, so the app can ask for a new password. */
export function watchRecovery(onChange: (v: boolean) => void): void {
    if (!REMOTE) return;
    if (/type=recovery/.test(window.location.hash || '')) onChange(true);
    void remote.onRecovery(() => onChange(true));
}

/* A link that is wrong, expired or already used comes back with an error in the URL. */
export function linkProblem(): string {
    const hay = `${window.location.hash || ''}${window.location.search || ''}`;
    if (/error_code=otp_expired/.test(hay) || /error=access_denied/.test(hay) || /error_code=otp_disabled/.test(hay)) {
        return 'This link has expired or was already used. Ask for a new one from the sign-in screen.';
    }
    if (/error=/.test(hay)) return 'This link is not valid any more. Ask for a new one from the sign-in screen.';
    return '';
}

export async function signOutRemote(): Promise<void> {
    if (REMOTE) await remote.signOut();
}

/* Pull this person's rows into the browser store. The founder also pulls the lists the
   control room shows. Everything a screen reads afterwards is unchanged. */
export async function hydrate(uid: string, admin = false): Promise<void> {
    if (!REMOTE) return;
    const [answers, exams, certs, codes, reqs] = await Promise.all([
        remote.pullAnswers(uid),
        remote.pullExams(uid),
        remote.pullCerts(uid),
        admin ? remote.pullCodes() : Promise.resolve([] as PremiumCode[]),
        remote.pullPremiumRequests(),
    ]);
    /* straight into the cache: a hydrate must not echo every row back to the database,
       which would duplicate the exam history on every sign-in */
    write(`progress.${uid}`, { m: answers.m, e: exams, c: answers.c });
    if (certs.length) write('certs', certs);
    saveRequests(reqs);
    if (admin) {
        saveCodes(codes);
        const [profiles, visits, videos, pdfs, notes, specialties] = await Promise.all([
            remote.pullProfiles(), remote.pullVisits(), remote.pullVideos(), remote.pullPdfs(), remote.pullNotes(), remote.pullSpecialties(),
        ]);
        if (profiles.length) {
            const mine = users();
            const merged = profiles.map((u) => {
                const old = mine.find((x) => x.id === u.id);
                return old && !u.email ? { ...u, email: old.email } : u;
            });
            mine.forEach((u) => { if (!merged.some((m) => m.id === u.id) && u.role === ADMIN_ROLE) merged.push(u); });
            saveUsers(merged);
        }
        if (visits.length) write('visits', visits);
        if (videos.length) saveVideos(videos);
        if (pdfs.length) saveAddedPdfs(pdfs);
        if (notes.length) saveNotes(notes);
        if (specialties.length) saveSpecialties(specialties);
    }
}
/* Grant premium for a period, in months. The database sets the end date; this browser keeps
   the same dates so the control room shows them without waiting for a reload. */
export async function grantPremium(uid: string, months: number): Promise<void> {
    const end = new Date();
    end.setMonth(end.getMonth() + Math.max(1, months));
    patchUser(uid, { premium: true, premiumAt: Date.now(), premiumUntil: end.getTime(), premiumSource: 'admin' });
    if (REMOTE) await remote.grantPremium(uid, months);
}

export function patchUser(id: string, patch: Partial<User>) {
    saveUsers(users().map((u) => (u.id === id ? { ...u, ...patch } : u)));
    if (REMOTE && patch.premium === false) void remote.revokePremium(id);
}

/* Delete a student. The database removes the account and everything hanging off it; the
   list in this browser drops them too, so the control room matches the database at once.
   Returns the reason when the database says no, null when it is done. */
export async function deleteStudent(id: string): Promise<string | null> {
    if (REMOTE) {
        const problem = await remote.deleteStudent(id);
        if (problem) return problem;
    }
    saveUsers(users().filter((u) => u.id !== id));
    return null;
}

/* Every student's activity in one read. The database path reads the real rows; the
   browser-only build has only this browser, so it answers empty. */
export async function allProgress() {
    if (REMOTE) return remote.allProgress();
    return { answers: [], exams: [], visits: [], anonymous: 0 } as Awaited<ReturnType<typeof remote.allProgress>>;
}

/* One student's record, for the founder's control room. The database path reads it live;
   the browser-only build has nothing to read, so it answers empty. */
export async function studentRecord(uid: string) {
    if (REMOTE) return remote.studentRecord(uid);
    const p = read<{ m: Record<string, '1' | '2'>; c: Record<string, number>; e: ExamRec[] }>(`progress.${uid}`, { m: {}, c: {}, e: [] });
    return {
        answers: Object.keys(p.m || {}).map((k) => ({ bank: 'premium', questionId: k, correct: p.m[k] === '2', choice: typeof (p.c || {})[k] === 'number' ? (p.c || {})[k] : null, at: 0 })),
        exams: (p.e || []).map((x) => ({ takenAt: Date.parse(x.d), mode: x.mode, questions: x.n, correct: x.c, seconds: x.sec, timed: false })),
        certs: [], visits: [], code: null,
    };
}

/* the founder's conversation list */
export async function threads() {
    if (!REMOTE) return [];
    return remote.adminThreads();
}
/* read receipts: the student's chat loaded it, and the student had it open */
export async function chatDelivered(): Promise<void> {
    if (!REMOTE) return;
    await remote.markDelivered();
}
export async function chatSeen(): Promise<void> {
    if (!REMOTE) return;
    await remote.markSeen();
}
/* The founder's conversation with one student: the thread, what was sent, and who is waiting. */
export async function thread(uid: string) {
    if (!REMOTE) return [];
    return remote.pullThread(uid);
}
export async function threadSend(uid: string, body: string) {
    if (!REMOTE) return 'Only the online build can send.';
    return remote.sendToStudent(uid, body);
}
export async function threadSendMedia(uid: string, kind: string, body: string, file: File) {
    if (!REMOTE) return { problem: 'Only the online build can send.' };
    const up = await remote.uploadChatMedia(uid, file);
    if (up.problem || !up.path) return { problem: up.problem || 'Could not upload that.' };
    const problem = await remote.sendToStudentMedia(uid, kind, body, { path: up.path, kind: up.kind || 'file', name: file.name });
    return problem ? { problem } : {};
}
export async function unreadThreads(): Promise<Record<string, number>> {
    if (!REMOTE) return {};
    return remote.adminUnreadThreads();
}
export async function threadRead(uid: string): Promise<void> {
    if (!REMOTE) return;
    await remote.markThreadRead(uid);
}
export async function mediaUrl(path: string): Promise<string | null> {
    if (!REMOTE) return null;
    return remote.chatMediaUrl(path);
}
/* Forgotten password: files a request for the founder, sends nothing. */
export async function requestResetLink(email: string, waiter?: string): Promise<void> {
    if (!REMOTE) return;
    await remote.requestResetLink(email, waiter);
}
export async function claimPasswordLink(waiter: string): Promise<string | null> {
    if (!REMOTE) return null;
    return remote.claimPasswordLink(waiter);
}
/* A one-time set-password link: made in the control room, redeemed on the site. */
export async function makePasswordLink(uid: string, waiter?: string | null): Promise<string | null> {
    if (!REMOTE) return null;
    return remote.makePasswordLink(uid, 24, waiter || null);
}
export async function redeemPasswordLink(token: string, password: string): Promise<'ok' | 'bad' | 'short'> {
    if (!REMOTE) return 'bad';
    return remote.redeemPasswordLink(token, password);
}
/* premium codes */
export const codes = () => read<PremiumCode[]>('codes', []);
/* Kill a code that has not been used. The database decides whether this caller may: the
   admin policy on premium_codes is the founder's, so a student's browser cannot do it. */
export async function revokeCode(code: string): Promise<boolean> {
    if (REMOTE) {
        const done = await remote.revokeCode(code);
        if (done) saveCodes(codes().map((c) => (c.code === code ? { ...c, revoked: true } : c)));
        return done;
    }
    const list = codes(); const c = list.find((x) => x.code === code);
    if (!c || c.usedBy) return false;
    saveCodes(list.map((x) => (x === c ? { ...x, revoked: true } : x)));
    return true;
}
export const saveCodes = (c: PremiumCode[]) => write('codes', c);
export async function redeemCode(userId: string, code: string): Promise<'ok' | 'invalid' | 'used'> {
    if (REMOTE) {
        const r = await remote.redeem(code);
        if (r === 'ok') patchUser(userId, { premium: true, premiumAt: Date.now() });
        return r;
    }
    const list = codes(); const c = list.find((x) => x.code === code.trim().toUpperCase());
    if (!c) return 'invalid';
    if (c.usedBy) return 'used';
    saveCodes(list.map((x) => (x === c ? { ...x, usedBy: userId, usedAt: Date.now() } : x)));
    patchUser(userId, { premium: true, premiumAt: Date.now() });
    return 'ok';
}

/* premium requests: a student asks from the premium page, the founder answers in the
   control room. In remote mode the database is the list; this file mirrors it. */
export const requests = () => read<PremiumRequest[]>('premium_requests', []);
export const saveRequests = (r: PremiumRequest[]) => write('premium_requests', r);
export function myRequest(uid: string): PremiumRequest | null {
    const mine = requests().filter((r) => r.userId === uid).sort((a, b) => b.createdAt - a.createdAt);
    return mine.length ? mine[0] : null;
}
export async function askForPremium(uid: string, email: string, note: string): Promise<string | null> {
    if (REMOTE) {
        const err = await remote.requestPremium(uid, email, note);
        if (err) return err;
    }
    const row: PremiumRequest = { id: rid('rq'), userId: uid, email: email.trim(), note: note.trim(), status: 'new', code: '', createdAt: Date.now() };
    saveRequests([row, ...requests()]);
    return null;
}
/* The founder's "check for new requests" button, and what a fresh sign-in does anyway. */
export async function refreshRequests(): Promise<void> {
    if (!REMOTE) return;
    saveRequests(await remote.pullPremiumRequests());
}
/* Making a code does not close the request: the founder closes it after sending. */
export async function codeForRequest(requestId: string): Promise<string | null> {
    let code: string | null = null;
    if (REMOTE) code = await remote.codeForRequest(requestId);
    else { code = makeCode(); saveCodes([{ code, createdAt: Date.now() }, ...codes()]); }
    if (!code) return null;
    saveRequests(requests().map((r) => (r.id === requestId ? { ...r, code } : r)));
    return code;
}
export async function finishRequest(requestId: string): Promise<void> {
    if (REMOTE) await remote.markRequestDone(requestId);
    saveRequests(requests().map((r) => (r.id === requestId ? { ...r, status: 'done' as const, handledAt: Date.now() } : r)));
}

/* progress */
export const progress = (uid: string) => read<Prog>(`progress.${uid}`, { m: {}, e: [] });
/* The fundamentals bank uses numeric ids ("1"…"500"); the premium bank uses q012 style ids.
   That is how a saved answer is filed under the right bank in the database. */
const bankOf = (id: string): 'fundamentals' | 'premium' => (/^\d+$/.test(id) ? 'fundamentals' : 'premium');
/* A saved answer belongs to the account that is signed in, never to the device. Practice
   done without an account stays in this browser for that visit and is never sent
   anywhere, and nothing done without an account can reach a later one: the push below
   only runs for the id of the account in the current session. */
const ACCOUNT_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function saveProgress(uid: string, p: Prog) {
    const prev = progress(uid);
    write(`progress.${uid}`, p);
    if (!REMOTE || !ACCOUNT_RE.test(uid) || session() !== uid) return;
    Object.keys(p.m).forEach((id) => {
        const pick = (p.c || {})[id];
        const wasPick = (prev.c || {})[id];
        if (prev.m[id] !== p.m[id] || pick !== wasPick) void remote.pushAnswer(uid, bankOf(id), id, p.m[id] === '1', pick);
    });
    if (p.e.length > prev.e.length) p.e.slice(prev.e.length).forEach((rec) => void remote.pushExam(uid, rec));
}

/* visits */
export const visits = () => read<Visit[]>('visits', []);
export function logVisit(v: Visit) {
    const all = visits(); all.push(v); write('visits', all.slice(-6000));
    if (REMOTE) void remote.logVisit(v.v, v.p, v.u || null);
}
/* The database keeps the device id in a uuid column, so it has to be a uuid: a made-up
   short string is rejected and the visit is lost without a trace. A browser that still
   holds a short one from before gets a new id once, and keeps it from then on. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const newUuid = (): string => {
    const c = typeof crypto !== 'undefined' ? crypto : null;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    const b = new Uint8Array(16);
    if (c && c.getRandomValues) c.getRandomValues(b);
    else for (let i = 0; i < 16; i += 1) b[i] = Math.floor(Math.random() * 256);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
export const visitorId = () => {
    let v = read<string>('visitor', '');
    if (!v || !UUID_RE.test(v)) { v = newUuid(); write('visitor', v); }
    return v;
};

/* content */
export const notes = () => read<Note[]>('notes', []);
export const saveNotes = (n: Note[]) => write('notes', n);
export const specialties = () => read<Specialty[]>('specialties', []);
export const saveSpecialties = (s: Specialty[]) => write('specialties', s);
export const customSubjects = () => read<{ n: string; a: string }[]>('subjects', []);
export const saveCustomSubjects = (s: { n: string; a: string }[]) => write('subjects', s);
export const certs = () => read<Cert[]>('certs', []);
export function saveCerts(c: Cert[]) {
    const prev = certs();
    write('certs', c);
    if (!REMOTE) return;
    c.filter((x) => !prev.some((p) => p.id === x.id)).forEach((x) => void remote.pushCert(x));
}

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

/* ── the PDF library: files the founder uploads to go with the videos ── */
export type Pdf = { id: string; title: string; desc: string; subject: string; video: string; videoUrl?: string; path?: string; fileName?: string; t: number };
export const addedPdfs = () => read<Pdf[]>('pdfs', []);
export const saveAddedPdfs = (p: Pdf[]) => write('pdfs', p);
export const allPdfs = () => addedPdfs();

/* ── his YouTube videos, shipped with the site ──────────────
   liveAt is when the video goes public (Cairo time). Before that the page shows a
   premieres state instead of a player that would fail. */
export type ChannelVideo = { id: string; title: string; subject: string; yt: string; liveAt: number };
export const BUILT_IN_VIDEOS: ChannelVideo[] = [
    { id: 'yt-lesson-1', title: "This week's questions, solved", subject: 'Nursing exam prep', yt: 'gThy1wtXg7U', liveAt: Date.parse('2026-12-18T20:00:00+02:00') },
    { id: 'yt-im-short', title: 'IM injection: the short', subject: 'Clinical skills', yt: 'PfstYBc7b1s', liveAt: Date.parse('2026-12-19T21:00:00+02:00') },
    { id: 'yt-pharm', title: 'Pharmacology: questions and answers', subject: 'Pharmacology', yt: 'EHhl9a8B-xw', liveAt: Date.parse('2026-12-25T20:00:00+02:00') },
];

/* One student's own premium record: the plan they are on and every unlock on it. The
   database path reads it live; the browser-only build has no plan record, so it answers
   null and the pages fall back to the account on this browser. */
export async function myPremiumDetail() {
    if (REMOTE) return remote.myPremiumDetail();
    const uid = session();
    const u = uid ? users().find((x) => x.id === uid) || null : null;
    if (!u) return null;
    return { premium: !!u.premium, since: u.premiumAt || null, until: u.premiumUntil || null, source: u.premiumSource || null, codes: [] as { code: string; usedAt: number }[] };
}

/* ── site settings: the few numbers the founder tunes from the control room ── */
export const settingsAll = () => read<Record<string, string>>('settings', {});
export function settingLocal(key: string, fallback: string) {
    const v = settingsAll()[key];
    return v === undefined || v === '' ? fallback : v;
}
export function saveSettingLocal(key: string, value: string) {
    write('settings', { ...settingsAll(), [key]: value });
}
/* Reads the shared value when the site runs on the database, and keeps a copy here so the
   screens can read it without waiting. Falls back to the stored copy when offline. */
export async function setting(key: string, fallback: string): Promise<string> {
    if (REMOTE) {
        const v = await remote.readSetting(key);
        if (v !== null && v !== '') { saveSettingLocal(key, v); return v; }
    }
    return settingLocal(key, fallback);
}
export async function putSetting(key: string, value: string): Promise<string | null> {
    saveSettingLocal(key, value);
    if (!REMOTE) return null;
    return remote.writeSetting(key, value);
}

/* ── the daily quiz ──────────────────────────────────────
   Recorded on its own so the leaderboard can count the quiz and nothing else. The board
   reads the database in remote mode and this browser in local mode. */
export type DailyAnswer = { uid: string; day: string; slot: number; qid: string; ok: boolean; t: number };
export const MIN_BOARD_ANSWERS = 10;
export const dailyAnswers = () => read<DailyAnswer[]>('daily', []);
export function saveDailyAnswer(day: string, slot: number, qid: string, ok: boolean) {
    const uid = session() || 'guest';
    const all = dailyAnswers().filter((d) => !(d.uid === uid && d.day === day && d.slot === slot));
    all.push({ uid, day, slot, qid, ok, t: Date.now() });
    write('daily', all.slice(-8000));
    if (REMOTE && ACCOUNT_RE.test(uid)) void remote.pushDailyAnswer(uid, day, slot, qid, ok);
}
export type BoardRow = remote.BoardRow & { me: boolean };
export async function leaderboardWeek(): Promise<BoardRow[]> {
    const me = session();
    if (REMOTE) {
        const rows = await remote.leaderboardWeek();
        if (rows) return rows.map((r) => ({ ...r, me: r.id === me }));
    }
    const week = Date.now() - 7 * 86400000;
    const per: Record<string, { a: number; c: number }> = {};
    dailyAnswers().filter((d) => d.t >= week).forEach((d) => {
        per[d.uid] = per[d.uid] || { a: 0, c: 0 };
        per[d.uid].a += 1;
        if (d.ok) per[d.uid].c += 1;
    });
    return users().filter((u) => u.role === 'student').map((u) => {
        const s = per[u.id] || { a: 0, c: 0 };
        return { id: u.id, name: `${u.first} ${u.family}`, answered: s.a, correct: s.c, pct: s.a ? Math.round((s.c / s.a) * 100) : 0, pos: 0, me: u.id === me };
    }).filter((r) => r.answered >= MIN_BOARD_ANSWERS)
        .sort((a, b) => b.pct - a.pct || b.answered - a.answered || a.name.localeCompare(b.name))
        .map((r, i) => ({ ...r, pos: i + 1 }));
}

/* Keeps an open board current. In local mode there is nothing to listen to: the same
   browser is the only writer. */
export function onBoardChange(cb: () => void): () => void {
    if (!REMOTE) return () => undefined;
    let stop: (() => void) | null = null;
    let dead = false;
    void remote.watchBoard(cb).then((off) => { if (dead) off(); else stop = off; });
    return () => { dead = true; if (stop) stop(); };
}

/* Refresh on one question: the answer is removed from this browser and from the account,
   so the question can be answered again. Nothing else is touched. */
export async function clearAnswer(uid: string, questionId: string) {
    const cur = progress(uid);
    const m = { ...cur.m };
    const c = { ...(cur.c || {}) };
    delete m[questionId];
    delete c[questionId];
    write(`progress.${uid}`, { ...cur, m, c });
    if (REMOTE && ACCOUNT_RE.test(uid) && session() === uid) await remote.clearAnswer(uid, bankOf(questionId), questionId);
}

/* The student's own last seven days, from the database in remote mode and from this
   browser in local mode. */
export type MyWeek = remote.MyWeek;
export async function myWeek(): Promise<MyWeek> {
    if (REMOTE) {
        const w = await remote.myWeek();
        if (w) return w;
    }
    const week = Date.now() - 7 * 86400000;
    const uid = session() || 'guest';
    const mine = dailyAnswers().filter((d) => d.uid === uid && d.t >= week);
    const answered = mine.length;
    const correct = mine.filter((d) => d.ok).length;
    const pct = answered ? Math.round((correct / answered) * 100) : 0;
    const ranked = answered >= MIN_BOARD_ANSWERS;
    return { answered, correct, pct, pos: 0, ranked };
}

/* ── the chat: one conversation per account ─────────────── */
export type ChatTurn = remote.ChatTurn;
export const chatLocal = () => read<ChatTurn[]>('chat', []);
export function chatSendLocal(t: ChatTurn) { const all = chatLocal(); all.push(t); write('chat', all.slice(-300)); }
export async function chatLoad(): Promise<{ turns: ChatTurn[]; lastRead: number }> {
    const uid = session();
    if (REMOTE && uid && ACCOUNT_RE.test(uid)) {
        const r = await remote.pullChat(uid);
        if (r) return r;
    }
    return { turns: chatLocal(), lastRead: read<number>('chatRead', 0) };
}
export async function chatSend(me: boolean, body: string, kind = 'help', helpId?: string) {
    const uid = session();
    chatSendLocal({ id: `l${Date.now()}`, me, body, at: Date.now(), kind, helpId });
    if (REMOTE && uid && ACCOUNT_RE.test(uid)) await remote.pushChat(uid, me ? 'out' : 'in', kind, body, helpId);
}
export async function chatMarkRead() {
    const uid = session();
    write('chatRead', Date.now());
    if (REMOTE && uid && ACCOUNT_RE.test(uid)) await remote.markChatRead(uid);
}
export function onChatChange(cb: () => void): () => void {
    if (!REMOTE) return () => undefined;
    let stop: (() => void) | null = null;
    let dead = false;
    void remote.watchChat(cb).then((off) => { if (dead) off(); else stop = off; });
    return () => { dead = true; if (stop) stop(); };
}
export const sendBroadcast = (body: string) => (REMOTE ? remote.sendBroadcast(body) : Promise.resolve(null));
export const broadcasts = () => (REMOTE ? remote.pullBroadcasts() : Promise.resolve([] as { id: string; body: string; at: number }[]));

/* ── push ─────────────────────────────────────────────────
   Subscribing is a browser act; the account stores the result so the server can reach that
   browser. The public key is read from the site's own view. */
export const pushPublicKey = () => (REMOTE ? remote.pushPublicKey() : Promise.resolve(null));
export async function savePushSubscription(sub: { endpoint: string; p256dh: string; auth: string }): Promise<string | null> {
    const uid = session();
    if (!REMOTE || !uid || !ACCOUNT_RE.test(uid)) return null;
    return remote.savePushSubscription(uid, sub);
}
export async function removePushSubscription(): Promise<void> {
    const uid = session();
    if (!REMOTE || !uid || !ACCOUNT_RE.test(uid)) return;
    await remote.removePushSubscription(uid);
}

/* The founder's list: names, emails and the week's numbers from one call. */
export type AdminStudent = remote.AdminStudent;
export const adminStudents = () => (REMOTE ? remote.pullStudents() : Promise.resolve(null));

/* ── the set the student is in the middle of, and their streak ──
   The account holds both. The device copy is read first so the screen paints instantly, then
   the account's copy wins when it is newer, which is what makes a second device pick up the
   same question. */
export async function setFromAccount(key: string) {
    if (!REMOTE) return null;
    const uid = session();
    if (!uid || !ACCOUNT_RE.test(uid)) return null;
    return remote.pullSet(key);
}
export async function pushSetToAccount(key: string, idxs: number[], picks: Record<string, number>, cur: number, done: boolean, at: number) {
    if (!REMOTE) return;
    const uid = session();
    if (!uid || !ACCOUNT_RE.test(uid)) return;
    await remote.pushSet({ key, idxs, picks, cur, done, at });
}
/* Consecutive days ending today or yesterday, from the account's own answer dates. */
export async function answerDays(): Promise<string[]> {
    if (!REMOTE) return [];
    const uid = session();
    if (!uid || !ACCOUNT_RE.test(uid)) return [];
    return remote.pullAnswerDays();
}
export function streakOf(days: string[]): number {
    if (!days.length) return 0;
    const set = new Set(days);
    const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = new Date();
    const start = new Date(today);
    if (!set.has(day(today))) {
        start.setDate(start.getDate() - 1);
        if (!set.has(day(start))) return 0;
    }
    let n = 0;
    const walk = new Date(start);
    while (set.has(day(walk))) { n += 1; walk.setDate(walk.getDate() - 1); }
    return n;
}

/* ── saved questions ──────────────────────────────────────
   Kept against the account so the list is the same on any phone. The device copy in the
   session is only the fallback when the connection drops. */
export async function savedIds(): Promise<string[] | null> {
    if (!REMOTE) return null;
    const uid = session();
    if (!uid || !ACCOUNT_RE.test(uid)) return null;
    return remote.pullSaved();
}
export function setSaved(uid: string, id: string, on: boolean) {
    if (!REMOTE || !uid || !ACCOUNT_RE.test(uid)) return;
    void remote.pushSaved(uid, id, on);
}
