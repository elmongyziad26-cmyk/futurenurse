import React from 'react';
import { FileCard, Link, NavLink, Navigate, Route, Routes, useNavigate, useParams, useLocation } from './files';

import founderPhoto from './photos/founder.png';
import q8Wound from './photos/q8-wound.webp';
import specFoundations from './specs/foundations.webp';
import specAdult from './specs/adult.webp';
import specFamily from './specs/family.webp';
import specMental from './specs/mental.webp';
import specOlder from './specs/older.webp';
import specCritical from './specs/critical.webp';
import specCommunity from './specs/community.webp';
import specPractice from './specs/practice.webp';
import detailPhoto from './photos/detail-bw.jpg';
import { Q, TOPICS, topicAr, countBy, SPECS, BASE, QBYID } from './data';
import type { BankQ } from './data';
import * as db from './db';
import { ADMIN_ROLE } from './flags';
import { NotifyCard } from './notify';
import { Landing, PlanPage, PlanChip, UpgradePage, SubscriptionPage, PaymentHistoryPage, usePremium, FREE_IDS, FREE_COUNT, FREE_EXAM_SIZE, FREE_PER_SUBJECT } from './plans';
import { FilesPage, FileViewPage, HandoutPage, LeaderboardPage } from './library';
import { FQ, FCOUNT, FTOPICS, byTopic, loadBundled } from './fundamentals';
import { saveAttempt, loadAttempt, itemOf, loadSet, saveSet, clearSet } from './attempt';
import { orderFor, newSeed } from './shuffle';
import { useResetWait, WaitCard, readWait } from './resetwait';
import { AuthProvider, useAuth, Head, Shell, Bar, PAGE_NAME, fmtDate, fmtDay, ContactPage } from './common';
import dictionary from './data/dictionary.json';

/* ── data ───────────────────────────────────────────────── */
const LEVELS = ['easy', 'medium', 'hard'];
const LEVEL_NAME: Record<string, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const KEYS = ['A', 'B', 'C', 'D'];
const KEYS_AR = ['أ', 'ب', 'ج', 'د'];


/* A subject picked on one page and used on the next (Subjects → Bank / Exam). */
const preset: { subject: string; ids: string[] | null; label: string } = { subject: 'all', ids: null, label: '' };

/* ── this visit (memory only; gone when the page is closed) ─ */
type Entry = { e: string; d: string; a: string; s: string; q: string[]; c: number };
const DICT = (dictionary as Entry[]).map((d) => ({ ...d, q: d.q.filter((id) => QBYID[id] !== undefined) })).map((d) => ({ ...d, c: d.q.length })).filter((d) => d.c > 0).sort((a, b) => a.e.toLowerCase().localeCompare(b.e.toLowerCase()));

type Session = {
    ans: Record<string, boolean>; marks: Record<string, 'k' | 'u'>; bm: string[]; daily: Record<string, number>;
    rec: (rows: { id: string; ok: boolean }[]) => void; mark: (id: string, v: 'k' | 'u') => void; clearMarks: () => void;
    toggle: (id: string) => void; setDaily: (day: string, k: number) => void; setBm: (ids: string[]) => void;
};
const SessionCtx = React.createContext<Session>({ ans: {}, marks: {}, bm: [], daily: {}, rec: () => undefined, mark: () => undefined, clearMarks: () => undefined, toggle: () => undefined, setDaily: () => undefined, setBm: () => undefined });

function SessionProvider({ children }: { children: React.ReactNode }) {
    const [ans, setAns] = React.useState<Record<string, boolean>>({});
    const [marks, setMarks] = React.useState<Record<string, 'k' | 'u'>>({});
    /* Saved questions are kept on the account. The device copy below is only what keeps the
       list on screen when the connection drops; SavedSync reconciles it with the account. */
    const [bm, setBm] = React.useState<string[]>(() => { try { const raw = window.localStorage.getItem('fn.saved'); const v = raw ? JSON.parse(raw) as string[] : []; return Array.isArray(v) ? v : []; } catch (_e) { return []; } });
    React.useEffect(() => { try { window.localStorage.setItem('fn.saved', JSON.stringify(bm)); } catch (_e) { /* ignore */ } }, [bm]);
    const [daily, setDailyState] = React.useState<Record<string, number>>({});
    const value: Session = {
        ans, marks, bm, daily,
        rec: (rows) => setAns((a) => { const n = { ...a }; rows.forEach((r) => { n[r.id] = r.ok; }); return n; }),
        mark: (id, v) => setMarks((m) => ({ ...m, [id]: v })),
        clearMarks: () => setMarks({}),
        toggle: (id) => setBm((b) => (b.indexOf(id) === -1 ? [...b, id] : b.filter((x) => x !== id))),
        setDaily: (day, k) => setDailyState((d) => (d[day] !== undefined ? d : { ...d, [day]: k })),
        setBm: (ids) => setBm(ids),
    };
    return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

/* Saved questions belong to the account: the list is read from it when someone signs in, and
   every tap on Save is written to it straight away, so the same questions open on the next
   phone. The device copy in SessionProvider stays as the fallback for a dropped connection. */
function SavedSync() {
    const sess = React.useContext(SessionCtx);
    const { user } = useAuth();
    const uid = user ? user.id : '';
    const known = React.useRef<string[] | null>(null);
    const [ready, setReady] = React.useState(false);
    /* the setter is kept in a ref so this effect runs once per account, not once per render:
       a pull on every render would put the list back to the account's copy under the tap */
    const setBm = React.useRef(sess.setBm);
    setBm.current = sess.setBm;
    React.useEffect(() => {
        if (!uid) { known.current = null; setReady(false); return undefined; }
        let live = true;
        setReady(false);
        void db.savedIds().then((ids) => {
            if (!live) return;
            if (ids === null) { setReady(false); return; }
            known.current = ids;
            setBm.current(ids);
            setReady(true);
        });
        return () => { live = false; };
    }, [uid]);
    React.useEffect(() => {
        if (!ready || !uid || !known.current) return;
        const before = known.current;
        const added = sess.bm.filter((id) => before.indexOf(id) === -1);
        const removed = before.filter((id) => sess.bm.indexOf(id) === -1);
        if (!added.length && !removed.length) return;
        known.current = sess.bm;
        added.forEach((id) => db.setSaved(uid, id, true));
        removed.forEach((id) => db.setSaved(uid, id, false));
    }, [sess.bm, ready, uid]);
    return null;
}

/* The date in Cairo decides which quiz everyone gets, so the site needs no server to pick it. */
function todayKey() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date()); } catch (_e) { return new Date().toISOString().slice(0, 10); }
}

/* The daily quiz: ten questions, the same for everyone, drawn from the date alone so no
   server has to hand them out. 97 shares no factor with the bank size, so the questions in
   one quiz never repeat. The founder sets how many there are from the control room; the
   number is stored with the site so every student gets the same length. */
const DAILY_COUNT_KEY = 'daily_quiz_count';
const DAILY_COUNT_DEFAULT = 10;
const DAILY_COUNT_MAX = 30;
function quizLength(raw: string | number) {
    const n = Math.round(Number(raw));
    return Number.isFinite(n) && n >= 1 ? Math.min(DAILY_COUNT_MAX, n) : DAILY_COUNT_DEFAULT;
}
function quizIndices(key: string, n: number) {
    const [y, m, d] = key.split('-').map(Number);
    const days = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
    const start = (((days * 331 + 17) % Q.length) + Q.length) % Q.length;
    const out: number[] = [];
    for (let i = 0; i < n; i += 1) out.push((start + i * 97) % Q.length);
    return out;
}
/* Reads the quiz length once per page, falling back to ten until the stored value arrives. */
function useDailyCount() {
    const [n, setN] = React.useState(DAILY_COUNT_DEFAULT);
    React.useEffect(() => {
        let live = true;
        db.setting(DAILY_COUNT_KEY, String(DAILY_COUNT_DEFAULT)).then((v) => { if (live) setN(quizLength(v)); }).catch(() => undefined);
        return () => { live = false; };
    }, []);
    return n;
}
const quizKey = (day: string, i: number) => `${day}#${i}`;

/* ── progress (per student when signed in, otherwise on this device) ── */
type ExamRec = db.ExamRec;
type Progress = { s: string; e: ExamRec[] };
const toS = (m: Record<string, string>) => Q.map((q) => m[q.i] || '0').join('');
const EMPTY: Progress = { s: '0'.repeat(Q.length), e: [] };

type Ctx = { p: Progress; m: Record<string, string>; c: Record<string, number>; save: (r: { idx: number; ok: boolean; pick?: number }[], rec?: ExamRec) => void; saveIds: (r: { id: string; ok: boolean; pick?: number }[]) => void; clear: (id: string) => void; reset: () => void; message: string; ready: boolean; mirrored: boolean };
const ProgressCtx = React.createContext<Ctx>({ p: EMPTY, m: {}, c: {}, save: () => undefined, saveIds: () => undefined, clear: () => undefined, reset: () => undefined, message: '', ready: true, mirrored: false });

function loadProg(uid: string): db.Prog {
    const cur = db.progress(uid);
    if (uid === 'guest' && !Object.keys(cur.m).length && !cur.e.length) {
        try { /* bring over progress saved by the first version of the site */
            const raw = window.localStorage.getItem('fn-progress.v1');
            if (raw) { const v = JSON.parse(raw) as { s: string; e: ExamRec[] }; const m: Record<string, '1' | '2'> = {};
                BASE.forEach((q, i) => { const c = v.s[i]; if (c === '1' || c === '2') m[q.i] = c; });
                const n = { m, e: v.e || [] }; db.saveProgress('guest', n); return n; }
        } catch (_e) { /* ignore */ }
    }
    return cur;
}

function ProgressProvider({ children }: { children: React.ReactNode }) {
    const { user } = useAuth();
    const uid = user ? user.id : 'guest';
    const sess = React.useContext(SessionCtx);
    const [prog, setProg] = React.useState<db.Prog>(() => loadProg(uid));
    const lastUid = React.useRef(uid);
    if (lastUid.current !== uid) { lastUid.current = uid; setProg(loadProg(uid)); }
    const mirrored = React.useMemo(() => { try { window.localStorage.setItem('fn-probe', '1'); return true; } catch (_e) { return false; } }, []);
    const write = (next: db.Prog) => { setProg(next); db.saveProgress(uid, next); };
    const save: Ctx['save'] = (rows, rec) => {
        const m = { ...prog.m };
        const c = { ...(prog.c || {}) };
        rows.forEach((r) => {
            m[Q[r.idx].i] = r.ok ? '1' : '2';
            /* the option they picked is kept too, so the card can show their own answer
               again after a reload, on this device or another one */
            if (r.pick !== undefined) c[Q[r.idx].i] = r.pick;
        });
        sess.rec(rows.map((r) => ({ id: Q[r.idx].i, ok: r.ok })));
        write({ m, e: rec ? [...prog.e, rec].slice(-15) : prog.e, c });
    };
    /* Refresh on a question: the answer goes, here and in the database, and the card
       becomes answerable again. Nothing else on the account is touched. */
    const clear: Ctx['clear'] = (id) => {
        const m = { ...prog.m };
        const c = { ...(prog.c || {}) };
        delete m[id];
        delete c[id];
        write({ m, e: prog.e, c });
        sess.rec([{ id, ok: false }]);
        void db.clearAnswer(uid, id);
    };
    /* the free area records progress by question id, because its questions are not in the bank */
    const saveIds: Ctx['saveIds'] = (rows) => {
        const m = { ...prog.m };
        const c = { ...(prog.c || {}) };
        rows.forEach((r) => {
            m[r.id] = r.ok ? '1' : '2';
            if (r.pick !== undefined) c[r.id] = r.pick;
        });
        sess.rec(rows.map((r) => ({ id: r.id, ok: r.ok })));
        write({ m, e: prog.e, c });
    };
    const reset = () => write({ m: {}, e: [] });
    const p: Progress = React.useMemo(() => ({ s: toS(prog.m), e: prog.e }), [prog]);
    const choices = prog.c || {};
    const note = user ? 'Progress is saved to your account in this development build.' : '';
    return <ProgressCtx.Provider value={{ p, m: prog.m, c: choices, save, saveIds, clear, reset, message: note, ready: true, mirrored }}>{children}</ProgressCtx.Provider>;
}

function subjectStats(p: Progress) {
    return TOPICS.map((t) => {
        let right = 0; let wrong = 0;
        Q.forEach((q, i) => { if (q.t === t.n) { const c = p.s[i]; if (c === '1') right += 1; else if (c === '2') wrong += 1; } });
        return { name: t.n, total: countBy(t.n), right, wrong, seen: right + wrong };
    });
}

/* ── small pieces ───────────────────────────────────────── */
function Mark({ on }: { on: boolean }) {
    return <svg width="13" height="14" viewBox="0 0 13 14" aria-hidden="true" focusable="false">
        <path d="M2.5 1.5h8v11L6.5 9.6 2.5 12.5z" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>;
}

function Check() {
    return <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
        <path d="M2.5 7.4 5.6 10.5 11.5 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>;
}



/* ── read the Arabic explanation out loud ───────────────── */
function SpeakButton({ text }: { text: string }) {
    const [on, setOn] = React.useState(false);
    const speak = () => {
        try {
            const synth = window.speechSynthesis;
            if (!synth) return;
            if (on) { synth.cancel(); setOn(false); return; }
            const u = new SpeechSynthesisUtterance(text);
            u.lang = 'ar-EG';
            const voice = synth.getVoices().find((v) => (v.lang || '').toLowerCase().indexOf('ar') === 0);
            if (voice) u.voice = voice;
            u.onend = () => setOn(false);
            u.onerror = () => setOn(false);
            synth.cancel(); synth.speak(u); setOn(true);
        } catch (_e) { setOn(false); }
    };
    return <button type="button" className="fn-ar-btn fn-ar-btn-in" onClick={speak} aria-label="Listen to the Arabic explanation">{on ? 'إيقاف' : '🔊 اسمع'}</button>;
}

/* ── question card (bank + exam review) ─────────────────── */
function QCard({ q, num, picked, onPick, compact, cta, seed, onRefresh, answeredBefore, figure }: { q: BankQ; num?: number; picked?: number; onPick?: (k: number) => void; compact?: boolean; cta?: React.ReactNode; seed?: string; onRefresh?: () => void; answeredBefore?: boolean; figure?: React.ReactNode }) {
    const [asking, setAsking] = React.useState(false);
    const [ar, setAr] = React.useState(true);
    const [ownSeed] = React.useState(newSeed);
    const sess = React.useContext(SessionCtx);
    const saved = sess.bm.indexOf(q.i) !== -1;
    /* answeredBefore covers an answer recorded before the site kept which option was
       picked: the question still reads as answered rather than looking untouched. */
    const revealed = picked !== undefined || !!answeredBefore;
    /* Options are drawn in a scrambled order so the correct one never sits in a fixed
       place. Everything below still speaks in original indices: answers, the picked
       option, and the reason that belongs to each option. */
    const order = React.useMemo(() => orderFor(q.i, seed || ownSeed, q.o.length), [q.i, seed, ownSeed, q.o.length]);
    const at = (idx: number) => order.indexOf(idx);
    const wrongs = order.filter((idx) => idx !== q.k);
    const gotIt = revealed && picked === q.k;
    return <article className="fn-card">
        <div className="fn-card-meta">
            <span className="fn-chip">{q.t} · {LEVEL_NAME[q.l]}</span>
            <span className="fn-card-tools">
                {num ? <span className="fn-card-count">#{num}</span> : null}
                {revealed && onRefresh ? <button type="button" className="fn-refresh" onClick={() => setAsking(true)}>Refresh</button> : null}
                {compact ? null : <button type="button" className={`fn-save${saved ? ' is-on' : ''}`} aria-pressed={saved} onClick={() => sess.toggle(q.i)}><Mark on={saved} />{saved ? 'Saved' : 'Save'}</button>}
            </span>
        </div>
        <p className="fn-question">{q.s}</p>
        {figure || null}
        <ul className="fn-options">
            {order.map((idx, pos) => {
                const text = q.o[idx];
                if (!revealed) {
                    return <li key={idx}>
                        <button type="button" className="fn-option fn-option-btn" onClick={() => onPick && onPick(idx)}>
                            <span className="fn-option-key">{KEYS[pos]}</span><span className="fn-option-text">{text}</span>
                        </button>
                    </li>;
                }
                const mine = picked === idx;
                return <li key={idx} className={`fn-option is-${idx === q.k ? 'right' : 'wrong'}${mine ? ' is-mine' : ''}`}>
                    <span className="fn-option-key">{KEYS[pos]}</span>
                    <span className="fn-option-text">{text}{mine ? <em className="fn-mine-tag"> Your answer</em> : null}</span>
                    {idx === q.k && <span className="fn-option-mark"><Check /></span>}
                </li>;
            })}
        </ul>
        {revealed && onRefresh && asking ? <div className="fn-refresh-confirm" role="alertdialog" aria-label="Clear your answer">
            <p>Your answer will be removed, and you can answer this question again.</p>
            <div className="fn-actions">
                <button type="button" className="fn-btn fn-btn-sm" onClick={() => { setAsking(false); onRefresh(); }}>Remove my answer</button>
                <button type="button" className="fn-btn fn-btn-line fn-btn-sm" onClick={() => setAsking(false)}>Keep it</button>
            </div>
        </div> : null}
        {revealed ? <React.Fragment>
            <p className="fn-verdict">{picked === -1 ? 'Not answered.' : picked === undefined ? 'You answered this before. Tap Refresh to answer it again.' : gotIt ? 'Correct.' : `Not quite. The answer is ${KEYS[at(q.k)]}.`}</p>
            {compact ? <details className="fn-wrongs fn-wrongs-details fn-right-details"><summary>Why this is right</summary>
                <p className="fn-answer-text">{q.n[q.k] || q.r}</p>
            </details> : <div className="fn-answer">
                <p className="fn-answer-label">Why this is right</p>
                <p className="fn-answer-text">{q.n[q.k] || q.r}</p>
            </div>}
            {compact && cta ? <div className="fn-start-cta-wrap">{cta}</div> : null}
            {compact ? <details className="fn-wrongs fn-wrongs-details"><summary>Why the others are wrong</summary>
                <ul>
                    {wrongs.map((idx) => <li key={idx}>
                        <span className="fn-wrong-text">{KEYS[at(idx)]}. {q.o[idx]}{picked === idx ? ' (your answer)' : ''}</span>
                        <span className="fn-wrong-why">{q.n[idx]}</span>
                    </li>)}
                </ul>
            </details> : <div className="fn-wrongs">
                <p className="fn-wrongs-label">Why the others are wrong</p>
                <ul>
                    {wrongs.map((idx) => <li key={idx}>
                        <span className="fn-wrong-text">{KEYS[at(idx)]}. {q.o[idx]}{picked === idx ? ' (your answer)' : ''}</span>
                        <span className="fn-wrong-why">{q.n[idx]}</span>
                    </li>)}
                </ul>
            </div>}
            {q.as || q.ar || (q.ao && q.ao.length) ? <div className="fn-ar-block">
                <div className="fn-ar-head"><span className="fn-ar-tag">الشرح بالعربي</span><SpeakButton text={[q.as, (q.ao || [])[q.k], (q.an || [])[q.k] || q.ar].filter(Boolean).join('. ')} /><button type="button" className="fn-ar-btn fn-ar-btn-in" aria-expanded={ar} onClick={() => setAr(!ar)}>{ar ? 'إخفاء' : 'إظهار'}</button></div>
            {ar ? <div className="fn-ar" dir="rtl" lang="ar" translate="no">
                {q.as ? <p className="fn-ar-q">{q.as}</p> : null}
                {(q.ao || [])[q.k] ? <p className="fn-ar-line"><strong>الإجابة الصحيحة ({KEYS_AR[at(q.k)]}):</strong> {(q.ao || [])[q.k]}</p> : null}
                <p className="fn-ar-line">{(q.an || [])[q.k] || q.ar}</p>
                {(q.ao || []).length ? <ul className="fn-ar-list">
                    {order.map((idx, pos) => idx === q.k ? null : <li key={idx}><strong>{KEYS_AR[pos]}. {(q.ao || [])[idx]}</strong><span>{(q.an || [])[idx]}</span></li>)}
                </ul> : null}
            </div> : null}
            </div> : null}
        </React.Fragment> : <p className="fn-hint">Pick an answer to see if you are right, and why.</p>}
    </article>;
}

/* ── home ───────────────────────────────────────────────── */
const STEPS = [
    ['1', 'Pick a subject', 'Twenty-five nursing subjects, from fundamentals to critical care. Start with the one you find hardest.'],
    ['2', 'Learn and practise', 'Answer questions, flip flashcards and look up terms. Every option is explained, with Arabic under each question.'],
    ['3', 'Test yourself', 'Sit a timed exam, then see your strong and weak subjects and go back to what you missed.'],
];

const TILES: [string, string, string][] = [
    ['/bank', 'Question bank', `${Q.length} questions. Pick an answer, then see why it is right and why the others are not.`],
    ['/flashcards', 'Flashcards', 'The same questions as cards. Flip, mark known or not yet, and move on.'],
    ['/dictionary', 'Medical dictionary', `${DICT.length} terms from the questions, each with an Arabic meaning.`],
    ['/daily', 'Daily quiz', 'Ten questions a day, the same for every student. Answer them, then see the reason for each.'],
    ['/exam', 'Practice exam', 'Mixed or by subject, timed or not, with a score and a review at the end.'],
    ['/profile', 'Your profile', 'Your answers, your weakest subject and the questions you saved.'],
];

function Home() {
    const { p } = React.useContext(ProgressCtx);
    const premium = usePremium();
    const { user } = useAuth();
    const answered = p.s.split('').filter((c) => c !== '0').length;
    const right = p.s.split('').filter((c) => c === '1').length;
    const note = db.notes().filter((n) => !n.premium || premium).sort((x, y) => y.t - x.t)[0];
    return <Shell>
        <main className="fn-main"><div className="fn-main-inner fn-narrow">
            <p className="fn-hello">Hello{user ? `, ${user.first}` : ''}.</p>
            <Link className="fn-big-cta" to={premium ? '/bank' : '/fundamentals'}>
                <span className="fn-big-cta-main">{premium ? 'Start studying' : 'Fundamentals'}</span>
                <span className="fn-big-cta-sub">{premium ? `${Q.length} questions` : `${FCOUNT()} questions, all free`}</span>
            </Link>
            {answered > 0 ? <p className="fn-tiny">{answered} answered · {Math.round((right / answered) * 100)}% right</p> : null}
            <div className="fn-tiles3">
                {premium ? <React.Fragment>
                    <Link className="fn-tile" to="/exam">Exam</Link>
                    <Link className="fn-tile" to="/mistakes">Mistakes</Link>
                    <Link className="fn-tile" to="/files">Files</Link>
                </React.Fragment> : <React.Fragment>
                    <Link className="fn-tile" to="/daily">Daily quiz</Link>
                    <Link className="fn-tile" to="/dictionary">Dictionary</Link>
                    <Link className="fn-tile" to="/files">Files</Link>
                </React.Fragment>}
            </div>
            <NotifyCard />
            {note ? <Link className="fn-noteline" to="/daily">{note.title}</Link> : null}
            <div className="fn-founder-mini">
                <img src={founderPhoto} alt="Ziad Elmongey, founder of Future Nurse" />
                <p>Ziad Elmongey<span>Founder</span></p>
            </div>
        </div></main>
    </Shell>;
}

/* ── the free area: fundamentals ─────────────────────────
   A separate area with its own screens. Nothing in it is locked, and nothing in it
   sends a free student to a premium screen. Its content lives in src/data/fundamentals.json
   so the whole set can be replaced when the full fundamentals bank arrives. */


/* The free bank is a file fetched on demand, so the free screens ask for it when they
   mount and the app re-renders when it lands. Deep links work the same as the menu. */
function useFreeBank() {
    React.useEffect(() => { if (!FCOUNT()) void loadBundled(); }, []);
}

function FundPage() {
    useFreeBank();
    const { m, saveIds, c: kept } = React.useContext(ProgressCtx);
    const answered = FQ.filter((q) => m[q.i] === '1' || m[q.i] === '2').length;
    const right = FQ.filter((q) => m[q.i] === '1').length;
    /* The two controls the paid bank has, on the screen free students actually open: one chip
       per topic with its count, and a search that reads the question, the options, the reason
       for each option and the Arabic. */
    const [topic, setTopic] = React.useState('all');
    const [text, setText] = React.useState('');
    const [picks, setPicks] = React.useState<Record<string, number>>({});
    const pickedOf = (id: string) => (picks[id] !== undefined ? picks[id] : kept[id]);
    const answeredBefore = (id: string) => pickedOf(id) === undefined && m[id] !== undefined;
    const pick = (q: BankQ, k: number) => {
        if (pickedOf(q.i) !== undefined) return;
        setPicks({ ...picks, [q.i]: k });
        saveIds([{ id: q.i, ok: k === q.k, pick: k }]);
    };
    const term = text.trim().toLowerCase();
    const found = FQ.filter((q) => (topic === 'all' || q.t === topic)
        && (!term || [q.s, q.o.join(' '), q.t, q.as || '', (q.ao || []).join(' '), q.r, (q.n || []).join(' '), q.ar || '', (q.an || []).join(' ')].join(' ').toLowerCase().indexOf(term) !== -1));
    const filtering = topic !== 'all' || term !== '';
    const reset = () => { setText(''); setTopic('all'); };
    return <Shell>
        <main className="fn-main"><Head eyebrow="Fundamentals" title="Fundamentals" sub="The base of nursing, topic by topic, in the order it is taught. Every question here is free, with the reason behind each option." /><div className="fn-main-inner fn-narrow">
            <Link className="fn-btn fn-land-cta" to="/fundamentals/quiz/all">Start a 10-question quiz</Link>
            {answered > 0 ? <p className="fn-tiny">{answered} of {FCOUNT()} answered · {Math.round((right / answered) * 100)}% right</p> : null}
            <div className="fn-tools">
                <input className="fn-input" type="search" placeholder="Search a question, a word, or a topic" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search" />
                <p className="fn-tools-count">It looks inside the questions, the answers, the reason for each option, and the Arabic, so a word from any of them finds the question.</p>
                <div className="fn-topics" role="group" aria-label="Topic">
                    <button type="button" className={`fn-topic${topic === 'all' ? ' is-on' : ''}`} onClick={() => setTopic('all')}>All {FQ.length}</button>
                    {FTOPICS.map((t) => <button key={t.id} type="button" className={`fn-topic${topic === t.name ? ' is-on' : ''}`} onClick={() => setTopic(t.name)}>{t.name} {t.n}</button>)}
                </div>
            </div>
            {filtering ? <React.Fragment>
                <p className="fn-tools-count">{found.length} question{found.length === 1 ? '' : 's'}</p>
                {found.length === 0 ? <div className="fn-empty">
                    <p>Nothing here matches that. Try a word from the question, the answer, or the reason.</p>
                    <button type="button" className="fn-btn fn-btn-sm" onClick={reset}>Show every topic</button>
                </div> : <div className="fn-list">{found.map((q) => <QCard key={q.i} q={q} picked={pickedOf(q.i)} answeredBefore={answeredBefore(q.i)} onPick={(k) => pick(q, k)} />)}</div>}
                <div className="fn-actions"><button type="button" className="fn-btn fn-btn-line fn-btn-sm" onClick={reset}>Back to the topics</button></div>
            </React.Fragment> : <ul className="fn-list fn-nolist fn-ftopics">
                {FTOPICS.map((t) => <li key={t.id}>
                    <Link className="fn-ftopic" to={`/fundamentals/${t.id}`}>
                        <span className="fn-ftopic-name">{t.name}{t.ar ? <span className="fn-ftopic-ar" dir="rtl" lang="ar" translate="no">{t.ar}</span> : null}</span>
                        <span className="fn-ftopic-meta">{t.n} questions · {t.easy} easy · {t.medium} medium · {t.hard} hard</span>
                    </Link>
                </li>)}
            </ul>}
        </div></main>
    </Shell>;
}

function FundTopicPage() {
    useFreeBank();
    const { topic } = useParams();
    const t = FTOPICS.find((x) => x.id === topic);
    const { saveIds, c: kept, m: marks, clear } = React.useContext(ProgressCtx);
    const [level, setLevel] = React.useState('all');
    const [text, setText] = React.useState('');
    const [picks, setPicks] = React.useState<Record<string, number>>({});
    if (!t) return <Shell><main className="fn-main"><Head eyebrow="Fundamentals" title="Topic not found" /><div className="fn-main-inner fn-narrow"><div className="fn-empty"><p>That topic is not here.</p><Link className="fn-btn" to="/fundamentals">All topics</Link></div></div></main></Shell>;
    const list = byTopic(t.id);
    const term = text.trim().toLowerCase();
    const shown = list.filter((q) => (level === 'all' || q.l === level)
        && (!term || [q.s, q.o.join(' '), q.as || '', (q.ao || []).join(' '), q.r, (q.n || []).join(' '), q.ar || '', (q.an || []).join(' ')].join(' ').toLowerCase().indexOf(term) !== -1));
    /* Same rule as the bank: the answer and the option picked stay on the account, and only
       Refresh on the card takes them away. */
    const pickedOf = (id: string) => (picks[id] !== undefined ? picks[id] : kept[id]);
    const answeredBefore = (id: string) => pickedOf(id) === undefined && marks[id] !== undefined;
    const pick = (q: BankQ, k: number) => {
        if (pickedOf(q.i) !== undefined) return;
        setPicks({ ...picks, [q.i]: k });
        saveIds([{ id: q.i, ok: k === q.k, pick: k }]);
    };
    const refresh = (q: BankQ) => {
        const next = { ...picks };
        delete next[q.i];
        setPicks(next);
        clear(q.i);
    };
    return <Shell>
        <main className="fn-main"><Head eyebrow="Fundamentals" title={t.name} sub={`${list.length} questions, all free, each one with the reason behind every option.`} /><div className="fn-main-inner fn-narrow">
            <div className="fn-tools">
                <div className="fn-tools-row">
                    <select className="fn-select" value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Difficulty">
                        <option value="all">All levels ({list.length})</option>
                        {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_NAME[l]} ({list.filter((q) => q.l === l).length})</option>)}
                    </select>
                    <input className="fn-input" type="search" placeholder="Search this topic" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search this topic" />
                </div>
                <p className="fn-tools-count">{shown.length} question{shown.length === 1 ? '' : 's'}</p>
            </div>
            <div className="fn-list">{shown.map((q) => <QCard key={q.i} q={q} picked={pickedOf(q.i)} answeredBefore={answeredBefore(q.i)} onPick={(k) => pick(q, k)} onRefresh={() => refresh(q)} />)}</div>
            <div className="fn-actions">
                <Link className="fn-btn" to={`/fundamentals/quiz/${t.id}`}>Sit a quiz on this topic</Link>
                <Link className="fn-btn fn-btn-line" to="/fundamentals">All topics</Link>
            </div>
        </div></main>
    </Shell>;
}

/* A quiz is ten questions, one at a time, each answered and explained before the next. */
function FundQuizPage({ topic }: { topic?: string }) {
    const t = topic && topic !== 'all' ? FTOPICS.find((x) => x.id === topic) : undefined;
    const pool = t ? byTopic(t.id) : FQ;
    const { saveIds } = React.useContext(ProgressCtx);
    /* The set survives a reload: the questions it picked, the answers already given, and the
       question the student was on. Nothing is lost if the connection drops. */
    const KEY = `fn.set.fundamentals.${topic || 'all'}`;
    const kept = React.useMemo(() => loadSet(KEY), [KEY]);
    const [idxs, setIdxs] = React.useState<number[]>(() => (kept && kept.idxs.length ? kept.idxs : shuffle(pool.map((_q, i) => i)).slice(0, Math.min(10, pool.length))));
    const [cur, setCur] = React.useState(kept ? Math.min(kept.cur, Math.max(0, (kept.idxs || []).length - 1)) : 0);
    const [picks, setPicks] = React.useState<Record<number, number>>(kept ? kept.picks : {});
    const [done, setDone] = React.useState(kept ? kept.done : false);
    const [sure, setSure] = React.useState(false);
    const [resumed] = React.useState(!!kept && !(kept && kept.done) && kept.cur > 0);
    /* The account is asked first, before anything is written to this device: its copy of the
       set wins when it is newer, which is what lets the student open another phone and carry
       on at the question they stopped at. Nothing is saved locally until that answer is in,
       or a fresh set drawn on a new device would overwrite the account's copy. */
    const [ready, setReady] = React.useState(false);
    React.useEffect(() => {
        let dead = false;
        void (async () => {
            let acc: Awaited<ReturnType<typeof db.setFromAccount>> = null;
            try { acc = await db.setFromAccount(KEY); } catch (_e) { acc = null; }
            if (dead) return;
            if (acc && acc.idxs && acc.idxs.length && acc.at > (kept ? kept.at : 0)) {
                setIdxs(acc.idxs);
                setPicks(acc.picks || {});
                setCur(Math.max(0, Math.min(acc.cur, acc.idxs.length - 1)));
                setDone(!!acc.done);
            }
            setReady(true);
        })();
        return () => { dead = true; };
    }, [KEY, kept]);
    React.useEffect(() => { if (ready) saveSet(KEY, { idxs, picks, cur, done, at: Date.now() }); }, [ready, KEY, idxs, picks, cur, done]);
    /* Every answer goes up to the account a moment later, so a lost connection costs at most
       the last second, and the device copy above already holds it. */
    React.useEffect(() => {
        if (!ready) return undefined;
        const t = window.setTimeout(() => { void db.pushSetToAccount(KEY, idxs, picks, cur, done, Date.now()); }, 900);
        return () => window.clearTimeout(t);
    }, [ready, KEY, idxs, picks, cur, done]);
    const startOver = () => {
        clearSet(KEY);
        setPicks({}); setDone(false); setCur(0); setSure(false);
        setIdxs(shuffle(pool.map((_q, i) => i)).slice(0, Math.min(10, pool.length)));
    };
    const back = t ? `/fundamentals/${t.id}` : '/fundamentals';
    if (!idxs.length) return <Shell><main className="fn-main"><Head eyebrow="Fundamentals" title="Nothing to quiz yet" /><div className="fn-main-inner fn-narrow"><div className="fn-empty"><p>There are no questions in this topic yet.</p><Link className="fn-btn" to="/fundamentals">All topics</Link></div></div></main></Shell>;
    const qs = idxs.map((i) => pool[i]);
    if (done) {
        const right = qs.filter((q, i) => picks[i] === q.k).length;
        return <Shell>
            <main className="fn-main"><Head eyebrow="Fundamentals" title={`${right} of ${qs.length} right`} sub={t ? t.name : 'Mixed, every topic'} /><div className="fn-main-inner fn-narrow">
                <div className="fn-score"><span className="fn-score-n">{Math.round((right / qs.length) * 100)}%</span><Bar pct={(right / qs.length) * 100} /></div>
                <AttemptButton title={t ? `${t.name} quiz` : 'Fundamentals quiz, every topic'} items={qs.map((q, i) => itemOf(q, picks[i] === undefined ? -1 : picks[i]))} />
                <div className="fn-list">{qs.map((q, i) => <QCard key={q.i} q={q} num={i + 1} picked={picks[i] === undefined ? -1 : picks[i]} />)}</div>
                <div className="fn-actions">
                    <button type="button" className="fn-btn" onClick={startOver}>A fresh set of questions</button>
                    <Link className="fn-btn fn-btn-line" to={back}>Back to {t ? t.name : 'Fundamentals'}</Link>
                </div>
            </div></main>
        </Shell>;
    }
    const q = qs[cur];
    const answered = picks[cur] !== undefined;
    const answer = (k: number) => {
        if (answered) return;
        setPicks({ ...picks, [cur]: k });
        saveIds([{ id: q.i, ok: k === q.k }]);
    };
    return <Shell>
        <main className="fn-main"><Head eyebrow="Fundamentals quiz" title={t ? t.name : 'Every topic'} sub={`Question ${cur + 1} of ${qs.length}. Pick an answer, read why, then move on.`} /><div className="fn-main-inner fn-narrow">
            <Bar pct={((cur + (answered ? 1 : 0)) / qs.length) * 100} />
            {resumed && cur > 0 ? <p className="fn-tiny">Picking up where you left off, question {cur + 1}. Your answers are kept on this device.</p> : null}
            {sure ? <div className="fn-next">
                <p><strong>Start this set again?</strong> Every answer you have given in it is cleared, and a new set of questions is drawn.</p>
                <div className="fn-actions">
                    <button type="button" className="fn-btn fn-btn-sm fn-btn-danger-solid" onClick={startOver}>Yes, clear my answers</button>
                    <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => setSure(false)}>Keep them</button>
                </div>
            </div> : <div className="fn-actions"><button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => setSure(true)}>Start over</button></div>}
            <QCard q={q} picked={picks[cur]} onPick={answer} />
            <div className="fn-pager">
                <button type="button" className="fn-btn fn-btn-line fn-btn-sm" disabled={cur === 0} onClick={() => setCur(cur - 1)}>Previous</button>
                <span className="fn-pager-n">{cur + 1} / {qs.length}</span>
                {cur < qs.length - 1
                    ? <button type="button" className="fn-btn fn-btn-sm" disabled={!answered} onClick={() => setCur(cur + 1)}>Next</button>
                    : <button type="button" className="fn-btn fn-btn-sm" disabled={!answered} onClick={() => setDone(true)}>See my score</button>}
            </div>
        </div></main>
    </Shell>;
}

function FundQuizRoute() {
    useFreeBank();
    const { topic } = useParams();
    return <FundQuizPage key={topic || 'all'} topic={topic} />;
}

/* Progress inside the free material only. */
/* The daily quiz numbers, shared by the free and the premium progress pages so every
   account sees the same thing: today out of the count, then the week and the position. */
/* The streak line, shared by the free and the premium progress pages. The number is counted
   from the account's own answer dates, so it is the same on every device. */
function StreakLine() {
    const [days, setDays] = React.useState<string[]>([]);
    React.useEffect(() => { let live = true; void db.answerDays().then((d) => { if (live) setDays(d); }).catch(() => undefined); return () => { live = false; }; }, []);
    const streak = db.streakOf(days);
    if (streak <= 0) return null;
    return <div className="fn-score-bar" role="status"><span><strong>{streak} day{streak === 1 ? '' : 's'} in a row.</strong> Answer one question today and the run goes on. It is saved on your account, so it follows you to any phone.</span></div>;
}

function QuizBlock() {
    const sess = React.useContext(SessionCtx);
    const count = useDailyCount();
    const day = todayKey();
    const idxs = quizIndices(day, count);
    const answered = idxs.filter((_q, i) => sess.daily[quizKey(day, i)] !== undefined).length;
    const right = idxs.filter((q, i) => sess.daily[quizKey(day, i)] === Q[q].k).length;
    const wrong = answered - right;
    const [week, setWeek] = React.useState<db.MyWeek | null>(null);
    React.useEffect(() => {
        let live = true;
        db.myWeek().then((w) => { if (live) setWeek(w); }).catch(() => undefined);
        return () => { live = false; };
    }, [answered]);
    return <React.Fragment>
        <StreakLine />
        <div className="fn-quiz-bar">
            <div className="fn-quiz-top"><strong>Today: {answered} of {idxs.length} answered</strong><span>{answered ? `${right} right \u00b7 ${wrong} wrong` : 'Not started'}</span></div>
            <Bar pct={idxs.length ? Math.round((answered / idxs.length) * 100) : 0} />
            <div className="fn-actions"><Link className="fn-btn fn-btn-sm" to="/daily">{answered ? "Back to today's quiz" : "Start today's quiz"}</Link></div>
        </div>
        <h2 className="fn-h3">Last seven days</h2>
        {week === null ? <p className="fn-sub">Reading your week...</p>
            : week.answered === 0 ? <div className="fn-empty"><p>No quiz answers in the last seven days yet. Today's quiz is ten questions and counts straight away.</p></div>
            : <React.Fragment>
                <div className="fn-stats">
                    <div className="fn-stat"><span className="fn-stat-n">{week.pct}%</span><span className="fn-stat-l">right this week</span></div>
                    <div className="fn-stat"><span className="fn-stat-n">{week.answered}</span><span className="fn-stat-l">{week.answered === 1 ? 'question answered' : 'questions answered'}</span></div>
                    <div className="fn-stat"><span className="fn-stat-n">{week.ranked ? `#${week.pos}` : '-'}</span><span className="fn-stat-l">{week.ranked ? 'on the board' : 'needs ten answers'}</span></div>
                </div>
                <div className="fn-actions"><Link className="fn-btn fn-btn-sm fn-btn-line" to="/leaderboard">Open the leaderboard</Link></div>
            </React.Fragment>}
    </React.Fragment>;
}

function LockedCard({ title, line }: { title: string; line: string }) {
    return <div className="fn-locked">
        <span className="fn-locked-tag">Premium</span>
        <h3 className="fn-locked-title">{title}</h3>
        <p className="fn-locked-line">{line}</p>
        <Link className="fn-btn fn-btn-line fn-btn-sm" to="/pricing">See the plans</Link>
    </div>;
}

/* The free progress page: the daily quiz, and where the student stands on the board that
   everyone can see. The rest of the progress area is premium, and it says so here rather
   than vanishing, so a free student can see what the account would open. */
function FreeProgressPage() {
    const sess = React.useContext(SessionCtx);
    const count = useDailyCount();
    const day = todayKey();
    const idxs = quizIndices(day, count);
    const answered = idxs.filter((_q, i) => sess.daily[quizKey(day, i)] !== undefined).length;
    const right = idxs.filter((q, i) => sess.daily[quizKey(day, i)] === Q[q].k).length;
    const wrong = answered - right;
    const [week, setWeek] = React.useState<db.MyWeek | null>(null);
    React.useEffect(() => {
        let live = true;
        db.myWeek().then((w) => { if (live) setWeek(w); }).catch(() => undefined);
        return () => { live = false; };
    }, [answered]);
    return <Shell>
        <main className="fn-main"><Head eyebrow="My progress" title="Your progress" sub="Your daily quiz, and where you stand on the board. The rest of the progress area opens with premium." /><div className="fn-main-inner fn-narrow">
            <StreakLine />
            <div className="fn-quiz-bar">
                <div className="fn-quiz-top"><strong>Today: {answered} of {idxs.length} answered</strong><span>{answered ? `${right} right · ${wrong} wrong` : 'Not started'}</span></div>
                <Bar pct={idxs.length ? Math.round((answered / idxs.length) * 100) : 0} />
                <div className="fn-actions"><Link className="fn-btn fn-btn-sm" to="/daily">{answered ? "Back to today's quiz" : "Start today's quiz"}</Link></div>
            </div>
            <h2 className="fn-h3">Last seven days</h2>
            {week === null ? <p className="fn-sub">Reading your week...</p>
                : week.answered === 0 ? <div className="fn-empty"><p>No quiz answers in the last seven days yet. Today's quiz is ten questions and counts straight away.</p></div>
                : <React.Fragment>
                    <div className="fn-stats">
                        <div className="fn-stat"><span className="fn-stat-n">{week.pct}%</span><span className="fn-stat-l">right this week</span></div>
                        <div className="fn-stat"><span className="fn-stat-n">{week.answered}</span><span className="fn-stat-l">{week.answered === 1 ? 'question answered' : 'questions answered'}</span></div>
                        <div className="fn-stat"><span className="fn-stat-n">{week.ranked ? `#${week.pos}` : '-'}</span><span className="fn-stat-l">{week.ranked ? 'on the board' : 'needs ten answers'}</span></div>
                    </div>
                    <div className="fn-actions"><Link className="fn-btn fn-btn-sm fn-btn-line" to="/leaderboard">Open the leaderboard</Link></div>
                </React.Fragment>}
            <h2 className="fn-h3">Opens with premium</h2>
            <LockedCard title="Question bank progress" line="Every question you have answered in the bank, by subject and by what you keep getting wrong." />
            <LockedCard title="Exams and results" line="Every exam you sat, your score, and the questions to go back to." />
            <LockedCard title="Specialties" line="The bank grouped the way a nursing course groups it, with a score for each one." />
            <p className="fn-note">{db.REMOTE ? 'Your quiz answers and your position are saved to your account.' : 'Your quiz answers are saved in this browser.'}</p>
        </div></main>
    </Shell>;
}

/* ── subjects ───────────────────────────────────────────── */
function Subjects() {
    const { p } = React.useContext(ProgressCtx);
    const stats = subjectStats(p);
    return <Shell>
        <main className="fn-main"><Head wide eyebrow="Subjects" title="Choose a subject" sub={`${TOPICS.length} subjects, ${Q.length} questions. Open one to study it, or sit an exam on it.`} /><div className="fn-main-inner">
            <div className="fn-grid">
                {TOPICS.map((t, i) => {
                    const s = stats[i];
                    const lv = LEVELS.map((l) => Q.filter((q) => q.t === t.n && q.l === l).length);
                    const pct = s.seen ? Math.round((s.right / s.seen) * 100) : 0;
                    return <div key={t.n} className="fn-subject">
                        <h3 className="fn-subject-name">{t.n}</h3>
                        <p className="fn-subject-ar" dir="rtl" lang="ar" translate="no">{t.a}</p>
                        <p className="fn-subject-meta">{s.total} questions · {lv[0]} easy · {lv[1]} medium · {lv[2]} hard</p>
                        {s.seen ? <div className="fn-subject-prog"><Bar pct={pct} /><span>{pct}% of {s.seen} answered</span></div> : <p className="fn-subject-meta">Not started</p>}
                        <div className="fn-subject-actions">
                            <Link className="fn-btn fn-btn-sm" to="/bank" onClick={() => { preset.subject = t.n; }}>Study</Link>
                            <Link className="fn-btn fn-btn-sm fn-btn-line" to="/exam" onClick={() => { preset.subject = t.n; }}>Exam</Link>
                        </div>
                    </div>;
                })}
            </div>
        </div></main>
    </Shell>;
}

/* ── question bank ──────────────────────────────────────── */
const PAGE = 10;

function BankPage() {
    /* The topic the student picked last time is remembered, so a weak topic is one tap away
       the next time they open the bank. */
    const [topic, setTopic] = React.useState(() => {
        if (preset.subject !== 'all') return preset.subject;
        try { const saved = window.localStorage.getItem('fn.bank.topic'); return saved && (saved === 'all' || TOPICS.some((t) => t.n === saved)) ? saved : 'all'; } catch (_e) { return 'all'; }
    });
    const [level, setLevel] = React.useState('all');
    const [text, setText] = React.useState('');
    const [only, setOnly] = React.useState<{ ids: string[]; label: string } | null>(preset.ids ? { ids: preset.ids, label: preset.label } : null);
    const [page, setPage] = React.useState(1);
    const [picks, setPicks] = React.useState<Record<string, number>>({});
    const { save, c: kept, m: marks, clear } = React.useContext(ProgressCtx);
    const topRef = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => { preset.subject = 'all'; preset.ids = null; preset.label = ''; }, []);
    /* An answered question stays answered: the option the student picked is on their
       account, so it is there after a reload, a sign-out or on another device. Only the
       Refresh button on the card takes it away. */
    const pickedOf = (id: string) => (picks[id] !== undefined ? picks[id] : kept[id]);
    const answeredBefore = (id: string) => pickedOf(id) === undefined && marks[id] !== undefined;
    const onPick = (q: BankQ, k: number) => {
        if (pickedOf(q.i) !== undefined) return;
        setPicks({ ...picks, [q.i]: k });
        save([{ idx: Q.indexOf(q), ok: k === q.k, pick: k }]);
    };
    const refresh = (q: BankQ) => {
        const next = { ...picks };
        delete next[q.i];
        setPicks(next);
        clear(q.i);
    };

    const premium = usePremium();
    const found = React.useMemo(() => {
        const term = text.trim().toLowerCase();
        return Q.map((q, idx) => ({ q, num: idx + 1 })).filter(({ q }) => {
            if (!premium && !FREE_IDS.has(q.i)) return false;
            if (only && only.ids.indexOf(q.i) === -1) return false;
            if (topic !== 'all' && q.t !== topic) return false;
            if (level !== 'all' && q.l !== level) return false;
            if (!term) return true;
            return [q.s, q.o.join(' '), q.t, q.as || '', (q.ao || []).join(' '), q.r, (q.n || []).join(' '), q.ar || '', (q.an || []).join(' ')].join(' ').toLowerCase().indexOf(term) !== -1;
        });
    }, [topic, level, text, only, premium]);

    const answeredN = found.filter(({ q }) => pickedOf(q.i) !== undefined || answeredBefore(q.i)).length;
    const rightN = found.filter(({ q }) => (pickedOf(q.i) !== undefined ? pickedOf(q.i) === q.k : marks[q.i] === '1')).length;
    const pages = Math.max(1, Math.ceil(found.length / PAGE));
    const cur = Math.min(page, pages);
    const shown = found.slice((cur - 1) * PAGE, cur * PAGE);
    const go = (n: number) => { setPage(n); if (topRef.current) topRef.current.scrollIntoView({ block: 'start' }); };
    const upd = (fn: () => void) => { fn(); setPage(1); };

    return <Shell>
        <main className="fn-main"><Head eyebrow="Question bank" title="Test yourself" sub="Pick an answer. Then you see the right one in blue, why it is right, and why every other option is wrong." /><div className="fn-main-inner fn-narrow">
            <PlanChip />
            {answeredN > 0 ? <div className="fn-score-bar" role="status">
                <span><strong>{rightN} of {answeredN} right</strong> · {Math.round((rightN / answeredN) * 100)}% of the questions you have answered</span>
            </div> : null}
            {only ? <div className="fn-next fn-only"><p>Showing the questions that use <strong>{only.label}</strong>.</p><button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => upd(() => setOnly(null))}>Show all questions</button></div> : null}
            <div className="fn-tools" ref={topRef}>
                <input className="fn-input" type="search" placeholder="Search a question, a word, or a topic" value={text} onChange={(e) => upd(() => setText(e.target.value))} aria-label="Search" />
                <p className="fn-tools-count">It looks inside the questions, the answers, the reason for each option, and the Arabic, so a word from any of them finds the question.</p>
                <div className="fn-topics" role="group" aria-label="Topic">
                    <button type="button" className={`fn-topic${topic === 'all' ? ' is-on' : ''}`} onClick={() => upd(() => { setTopic('all'); try { window.localStorage.setItem('fn.bank.topic', 'all'); } catch (_e) { /* private mode */ } })}>All {premium ? Q.length : FREE_COUNT}</button>
                    {TOPICS.map((t) => <button key={t.n} type="button" className={`fn-topic${topic === t.n ? ' is-on' : ''}`} onClick={() => upd(() => { setTopic(t.n); try { window.localStorage.setItem('fn.bank.topic', t.n); } catch (_e) { /* private mode */ } })}>{t.n} {premium ? countBy(t.n) : Math.min(FREE_PER_SUBJECT, countBy(t.n))}</button>)}
                </div>
                <p className="fn-tools-count">The topic you pick stays picked until you change it.</p>
                <div className="fn-tools-row">
                    <select className="fn-select fn-select-sm" value={level} onChange={(e) => upd(() => setLevel(e.target.value))} aria-label="Difficulty">
                        <option value="all">All levels</option>
                        {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_NAME[l]}</option>)}
                    </select>
                </div>
                <p className="fn-tools-count">{found.length === 0 ? 'No questions match.' : `${(cur - 1) * PAGE + 1}-${Math.min(cur * PAGE, found.length)} of ${found.length}`}</p>
            </div>
            <div className="fn-list">{shown.map(({ q, num }) => <QCard key={q.i} q={q} num={num} picked={pickedOf(q.i)} answeredBefore={answeredBefore(q.i)} onPick={(k) => onPick(q, k)} onRefresh={() => refresh(q)} />)}</div>
            {pages > 1 && <nav className="fn-pager" aria-label="Pages">
                <button type="button" className="fn-btn fn-btn-line fn-btn-sm" disabled={cur <= 1} onClick={() => go(cur - 1)}>Previous</button>
                <span className="fn-pager-n">{cur} / {pages}</span>
                <button type="button" className="fn-btn fn-btn-sm" disabled={cur >= pages} onClick={() => go(cur + 1)}>Next</button>
            </nav>}
        </div></main>
    </Shell>;
}

/* ── exam ───────────────────────────────────────────────── */
const SEC_PER_Q = 90;
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

type Run = { idxs: number[]; answers: number[]; timed: boolean; limit: number; label: string; seed: string };

function shuffle<T>(a: T[]): T[] {
    const r = a.slice();
    for (let i = r.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
    return r;
}

function ExamPage() {
    const { p: prog, save } = React.useContext(ProgressCtx);
    const sess = React.useContext(SessionCtx);
    const premium = usePremium();
    const today = new Date().toISOString().slice(0, 10);
    const freeUsed = prog.e.some((x) => x.d === today);
    const [subject, setSubject] = React.useState(preset.subject);
    const [level, setLevel] = React.useState('all');
    const [count, setCount] = React.useState(20);
    const [timed, setTimed] = React.useState(true);
    const [run, setRun] = React.useState<Run | null>(null);
    const [cur, setCur] = React.useState(0);
    const [left, setLeft] = React.useState(0);
    const [done, setDone] = React.useState<{ run: Run; used: number } | null>(null);
    const [wrongOnly, setWrongOnly] = React.useState(false);
    const startedAt = React.useRef(0);
    React.useEffect(() => { preset.subject = 'all'; preset.ids = null; preset.label = ''; }, []);

    const onlyIds = React.useMemo(() => preset.ids, []);
    const pool = Q.map((q, i) => i).filter((i) => (premium || FREE_IDS.has(Q[i].i)) && (onlyIds ? onlyIds.indexOf(Q[i].i) !== -1 : (subject === 'all' || Q[i].t === subject)) && (level === 'all' || Q[i].l === level));
    const n = Math.min(premium ? count : FREE_EXAM_SIZE, pool.length);

    const finish = React.useCallback((r: Run) => {
        const used = Math.round((Date.now() - startedAt.current) / 1000);
        const rows = r.idxs.map((idx, k) => ({ idx, ok: r.answers[k] === Q[idx].k, answered: r.answers[k] >= 0 })).filter((x) => x.answered);
        const correct = r.idxs.filter((idx, k) => r.answers[k] === Q[idx].k).length;
        save(rows, { d: new Date().toISOString().slice(0, 10), n: r.idxs.length, c: correct, sec: used, mode: r.label });
        setDone({ run: r, used });
        setRun(null);
        window.scrollTo(0, 0);
    }, [save]);

    React.useEffect(() => {
        if (!run || !run.timed) return undefined;
        const id = window.setInterval(() => {
            setLeft((v) => v - 1);
        }, 1000);
        return () => window.clearInterval(id);
    }, [run]);
    React.useEffect(() => { if (run && run.timed && left <= 0) finish(run); }, [left, run, finish]);

    const startSubject = (name: string) => {
        const pickFrom = Q.map((q, i) => i).filter((i) => Q[i].t === name && (premium || FREE_IDS.has(Q[i].i)));
        const idxs = shuffle(pickFrom).slice(0, Math.min(FREE_EXAM_SIZE, pickFrom.length));
        if (!idxs.length) return;
        const r: Run = { idxs, answers: idxs.map(() => -1), timed: false, limit: idxs.length * SEC_PER_Q, label: name, seed: newSeed() };
        startedAt.current = Date.now();
        setLeft(r.limit); setCur(0); setDone(null); setWrongOnly(false); setRun(r);
        window.scrollTo(0, 0);
    };

    const start = () => {
        const idxs = shuffle(pool).slice(0, n);
        const label = `${subject === 'all' ? 'Mixed' : subject}${level === 'all' ? '' : ` · ${LEVEL_NAME[level]}`}`;
        const r: Run = { idxs, answers: idxs.map(() => -1), timed: premium ? timed : false, limit: idxs.length * SEC_PER_Q, label, seed: newSeed() };
        startedAt.current = Date.now();
        setLeft(r.limit); setCur(0); setDone(null); setWrongOnly(false); setRun(r);
        window.scrollTo(0, 0);
    };
    /* The answer counts the moment it is tapped: it goes to the account here, not when the
       exam ends, so a phone that dies mid-exam has not lost what was already answered. */
    const pick = (k: number) => {
        if (!run) return;
        const idx = run.idxs[cur];
        const a = run.answers.slice(); a[cur] = k; setRun({ ...run, answers: a });
        save([{ idx, ok: k === Q[idx].k, pick: k }]);
    };

    /* running */
    if (run) {
        const q = Q[run.idxs[cur]];
        const savedHere = sess.bm.indexOf(q.i) !== -1;
        const answered = run.answers.filter((a) => a >= 0).length;
        return <Shell>
            <main className="fn-main"><div className="fn-main-inner fn-narrow">
                <div className="fn-exam-top">
                    <span className="fn-exam-q">Question {cur + 1} of {run.idxs.length}</span>
                    {run.timed ? <span className={`fn-timer${left <= 60 ? ' is-low' : ''}`} role="timer">{fmt(Math.max(0, left))}</span> : <span className="fn-timer">Untimed</span>}
                </div>
                <Bar pct={(answered / run.idxs.length) * 100} />
                <article className="fn-card fn-exam-card">
                    <div className="fn-card-meta"><span className="fn-chip">{q.t}</span>
                        <span className="fn-card-tools"><button type="button" className={`fn-save${savedHere ? ' is-on' : ''}`} aria-pressed={savedHere} onClick={() => sess.toggle(q.i)}><Mark on={savedHere} />{savedHere ? 'Saved' : 'Save'}</button></span></div>
                    <p className="fn-question">{q.s}</p>
                    <ul className="fn-options">
                        {orderFor(q.i, run.seed, q.o.length).map((idx, pos) => <li key={idx}>
                            <button type="button" className={`fn-option fn-option-btn${run.answers[cur] === idx ? ' is-picked' : ''}`} onClick={() => pick(idx)}>
                                <span className="fn-option-key">{KEYS[pos]}</span><span className="fn-option-text">{q.o[idx]}</span>
                            </button>
                        </li>)}
                    </ul>
                </article>
                <div className="fn-pager">
                    <button type="button" className="fn-btn fn-btn-line fn-btn-sm" disabled={cur === 0} onClick={() => setCur(cur - 1)}>Previous</button>
                    <span className="fn-pager-n">{answered} answered</span>
                    {cur < run.idxs.length - 1
                        ? <button type="button" className="fn-btn fn-btn-sm" onClick={() => setCur(cur + 1)}>Next</button>
                        : <button type="button" className="fn-btn fn-btn-sm" onClick={() => finish(run)}>Finish exam</button>}
                </div>
                <div className="fn-palette" aria-label="Jump to question">
                    {run.idxs.map((_, k) => <button key={k} type="button" className={`fn-pal${k === cur ? ' is-cur' : ''}${run.answers[k] >= 0 ? ' is-done' : ''}`} onClick={() => setCur(k)}>{k + 1}</button>)}
                </div>
                <div className="fn-actions fn-exam-end">
                    <button type="button" className="fn-btn fn-btn-line fn-btn-sm" onClick={() => finish(run)}>Finish exam now</button>
                    <p className="fn-tools-count">Unanswered questions count as wrong.</p>
                </div>
            </div></main>
        </Shell>;
    }

    /* results */
    if (done) {
        const r = done.run;
        const total = r.idxs.length;
        const correct = r.idxs.filter((idx, k) => r.answers[k] === Q[idx].k).length;
        const pct = Math.round((correct / total) * 100);
        const by: Record<string, [number, number]> = {};
        r.idxs.forEach((idx, k) => { const t = Q[idx].t; by[t] = by[t] || [0, 0]; by[t][1] += 1; if (r.answers[k] === Q[idx].k) by[t][0] += 1; });
        const rows = Object.keys(by).map((t) => ({ t, c: by[t][0], n: by[t][1], pct: Math.round((by[t][0] / by[t][1]) * 100) })).sort((a, b) => a.pct - b.pct || b.n - a.n);
        const verdict = (x: { pct: number; n: number }) => x.n < 2 ? 'Too few to judge' : x.pct >= 75 ? 'Strong' : x.pct >= 50 ? 'Fair' : 'Needs work';
        const list = r.idxs.map((idx, k) => ({ idx, k })).filter(({ idx, k }) => !wrongOnly || r.answers[k] !== Q[idx].k);
        return <Shell>
            <main className="fn-main"><Head eyebrow="Results" title={`${correct} of ${total} correct`} sub={`${pct}% · ${r.label} · time ${fmt(done.used)}${r.timed ? ` of ${fmt(r.limit)}` : ''}`} /><div className="fn-main-inner fn-narrow">
                <div className="fn-score"><span className="fn-score-n">{pct}%</span><Bar pct={pct} /></div>
                <h2 className="fn-h3">Strengths and weaknesses</h2>
                <ul className="fn-sw">
                    {rows.map((x) => <li key={x.t}>
                        <div className="fn-sw-top"><span className="fn-sw-name">{x.t}</span><span className={`fn-tag fn-tag-${verdict(x) === 'Strong' ? 'strong' : verdict(x) === 'Needs work' ? 'weak' : 'mid'}`}>{verdict(x)}</span></div>
                        <Bar pct={x.pct} />
                        <span className="fn-sw-n">{x.c} of {x.n}</span>
                    </li>)}
                </ul>
                <div className="fn-actions">
                    <button type="button" className="fn-btn" onClick={() => { setDone(null); }}>New exam</button>
                    <Link className="fn-btn fn-btn-line" to="/progress">See progress</Link>
                </div>
                <AttemptButton title={r.label} items={r.idxs.map((idx, k) => itemOf(Q[idx], r.answers[k] === undefined ? -1 : r.answers[k]))} />
                <CertButton mode={r.label} c={correct} n={total} />
                <h2 className="fn-h3">Review</h2>
                <label className="fn-check"><input type="checkbox" checked={wrongOnly} onChange={(e) => setWrongOnly(e.target.checked)} /> Show only the ones I got wrong or skipped</label>
                <div className="fn-list">
                    {list.length === 0 ? <p className="fn-sub">Nothing to review. Every answer was right.</p> : list.map(({ idx, k }) => <QCard key={idx} q={Q[idx]} num={k + 1} picked={r.answers[k]} seed={r.seed} />)}
                </div>
            </div></main>
        </Shell>;
    }

    /* setup */
    return <Shell>
        <main className="fn-main"><Head eyebrow="Exam mode" title="Sit a practice exam" sub="Answers stay hidden until you finish. Then you get a score, your strong and weak subjects, and every explanation." /><div className="fn-main-inner fn-narrow">
            <div className="fn-card fn-quick">
                <p className="fn-label">Tomorrow's exam</p>
                <p className="fn-sub">Pick the subject you are being examined on. Ten questions from it, right now.</p>
                <div className="fn-chips fn-quick-chips">
                    {TOPICS.map((t) => <button key={t.n} type="button" className="fn-chip fn-chip-btn" disabled={!premium && freeUsed} onClick={() => startSubject(t.n)}>{t.n}</button>)}
                </div>
            </div>
            <div className="fn-setup">
                <label className="fn-field"><span>Subject</span>
                    <select className="fn-select" value={subject} onChange={(e) => setSubject(e.target.value)}>
                        <option value="all">All subjects, mixed</option>
                        {TOPICS.map((t) => <option key={t.n} value={t.n}>{t.n} ({countBy(t.n)})</option>)}
                    </select></label>
                <label className="fn-field"><span>Difficulty</span>
                    <select className="fn-select" value={level} onChange={(e) => setLevel(e.target.value)}>
                        <option value="all">All levels</option>
                        {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_NAME[l]}</option>)}
                    </select></label>
                {premium ? <React.Fragment>
                    <div className="fn-field"><span>College style</span>
                        <div className="fn-actions"><button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => { setCount(50); setTimed(true); }}>50 questions · 60 minutes</button></div></div>
                    <div className="fn-field"><span>Questions</span>
                        <div className="fn-seg" role="group" aria-label="Number of questions">
                            {[10, 20, 30, 50].map((c) => <button key={c} type="button" className={count === c ? 'is-on' : ''} onClick={() => setCount(c)}>{c}</button>)}
                        </div></div>
                    <div className="fn-field"><span>Timer</span>
                        <div className="fn-seg" role="group" aria-label="Timer">
                            <button type="button" className={timed ? 'is-on' : ''} onClick={() => setTimed(true)}>Timed</button>
                            <button type="button" className={timed ? '' : 'is-on'} onClick={() => setTimed(false)}>Untimed</button>
                        </div></div>
                </React.Fragment> : <div className="fn-planbar fn-planbar-flat" role="note">
                    <span><strong>Free plan</strong> · one {FREE_EXAM_SIZE}-question untimed exam a day</span>
                    <Link className="fn-btn fn-btn-sm" to="/plan">Unlimited with premium</Link>
                </div>}
                <p className="fn-tools-count">{pool.length === 0 ? 'No questions match these choices.' : `${n} questions${premium && n < count ? ` (only ${pool.length} match)` : ''}${premium && timed ? ` · ${fmt(n * SEC_PER_Q)} on the clock` : ''}`}</p>
                {!premium && freeUsed ? <p className="fn-error">You have already taken today's free exam. The next one is tomorrow, or premium gives you unlimited exams now. <Link to="/plan">See premium</Link></p> : null}
                <button type="button" className="fn-btn" disabled={pool.length === 0 || (!premium && freeUsed)} onClick={start}>Start exam</button>
            </div>
        </div></main>
    </Shell>;
}

/* ── progress ───────────────────────────────────────────── */
function ProgressPage() {
    const { p, reset, message, mirrored } = React.useContext(ProgressCtx);
    const [sure, setSure] = React.useState(false);
    /* the streak is read from the account's own answer dates, so it is the same on every device */
    const [days, setDays] = React.useState<string[]>([]);
    React.useEffect(() => { void db.answerDays().then(setDays); }, []);
    const streak = db.streakOf(days);
    const stats = subjectStats(p).filter((s) => s.seen > 0).map((s) => ({ ...s, pct: Math.round((s.right / s.seen) * 100) })).sort((a, b) => a.pct - b.pct);
    const seen = stats.reduce((a, s) => a + s.seen, 0);
    const right = stats.reduce((a, s) => a + s.right, 0);
    const acc = seen ? Math.round((right / seen) * 100) : 0;
    const weakest = stats.filter((s) => s.seen >= 2)[0];
    return <Shell>
        <main className="fn-main"><Head eyebrow="Progress" title="Your progress" sub="Your daily quiz and where you stand on the board, then the exams you have taken." /><div className="fn-main-inner fn-narrow">
            {streak > 0 ? <div className="fn-score-bar" role="status"><span><strong>{streak} day{streak === 1 ? '' : 's'} in a row.</strong> Answer one question today and the run goes on.</span></div> : null}
            <QuizBlock />
            {p.e.length === 0 ? <div className="fn-empty">
                <p>No exams yet. Take one and your strengths and gaps show up here.</p>
                <Link className="fn-btn" to="/exam">Sit an exam</Link>
            </div> : <React.Fragment>
                <div className="fn-stats">
                    <div className="fn-stat"><span className="fn-stat-n">{p.e.length}</span><span className="fn-stat-l">exams taken</span></div>
                    <div className="fn-stat"><span className="fn-stat-n">{seen}<small> / {Q.length}</small></span><span className="fn-stat-l">{seen === 1 ? 'question answered' : 'questions answered'}</span></div>
                    <div className="fn-stat"><span className="fn-stat-n">{acc}%</span><span className="fn-stat-l">latest-answer accuracy</span></div>
                </div>
                {weakest ? <div className="fn-next"><p><strong>Weakest so far: {weakest.name}</strong> ({weakest.pct}% of {weakest.seen}).</p>
                    <Link className="fn-btn fn-btn-sm" to="/exam" onClick={() => { preset.subject = weakest.name; }}>Practise it</Link></div> : null}
                <h2 className="fn-h3">By subject, weakest first</h2>
                <ul className="fn-sw">
                    {stats.map((s) => <li key={s.name}>
                        <div className="fn-sw-top"><span className="fn-sw-name">{s.name}</span><span className="fn-sw-n">{s.right} of {s.seen} right</span></div>
                        <Bar pct={s.pct} />
                    </li>)}
                </ul>
                <h2 className="fn-h3">Recent exams</h2>
                <ul className="fn-recent">
                    {p.e.slice().reverse().map((e, i) => <li key={i}><span>{e.d} · {e.mode}</span><span>{e.c}/{e.n} · {Math.round((e.c / e.n) * 100)}% · {fmt(e.sec)}</span></li>)}
                </ul>
                {sure
                    ? <div className="fn-actions"><button type="button" className="fn-btn fn-btn-sm" onClick={() => { reset(); setSure(false); }}>Yes, clear my progress</button><button type="button" className="fn-btn fn-btn-line fn-btn-sm" onClick={() => setSure(false)}>Keep it</button></div>
                    : <button type="button" className="fn-ar-btn" onClick={() => setSure(true)}>Clear my progress</button>}
            </React.Fragment>}
            <p className="fn-note">{db.REMOTE ? 'Progress is saved to your account.' : (mirrored ? 'Progress is saved in this browser.' : (message || 'Progress is not saved between visits yet.'))}</p>
        </div></main>
    </Shell>;
}

/* ── flashcards ─────────────────────────────────────────── */
function FlashPage() {
    const sess = React.useContext(SessionCtx);
    const premium = usePremium();
    const [subject, setSubject] = React.useState(preset.subject);
    const [mode, setMode] = React.useState<'all' | 'todo' | 'saved'>('all');
    const [i, setI] = React.useState(0);
    const [flip, setFlip] = React.useState(false);
    const rank = React.useMemo(() => shuffle(Q.map((_q, k) => k).filter((k) => premium || FREE_IDS.has(Q[k].i))), [premium]);
    React.useEffect(() => { preset.subject = 'all'; preset.ids = null; preset.label = ''; }, []);
    const deck = rank.filter((k) => {
        const q = Q[k];
        if (subject !== 'all' && q.t !== subject) return false;
        if (mode === 'todo') return sess.marks[q.i] !== 'k';
        if (mode === 'saved') return sess.bm.indexOf(q.i) !== -1;
        return true;
    });
    const total = premium ? (subject === 'all' ? Q.length : countBy(subject)) : Q.filter((q) => FREE_IDS.has(q.i) && (subject === 'all' || q.t === subject)).length;
    const knownN = Q.filter((q) => (subject === 'all' || q.t === subject) && sess.marks[q.i] === 'k').length;
    const unsureN = Q.filter((q) => (subject === 'all' || q.t === subject) && sess.marks[q.i] === 'u').length;
    const at = Math.min(i, Math.max(0, deck.length - 1));
    const q = deck.length ? Q[deck[at]] : null;
    const move = (n: number) => { setI(Math.max(0, Math.min(deck.length - 1, n))); setFlip(false); };
    const choose = (v: 'k' | 'u') => {
        if (!q) return;
        sess.mark(q.i, v);
        setFlip(false);
        if (!(mode === 'todo' && v === 'k')) setI(at + 1 >= deck.length ? 0 : at + 1);
    };
    const changeFilter = (fn: () => void) => { fn(); setI(0); setFlip(false); };
    const saved = q ? sess.bm.indexOf(q.i) !== -1 : false;

    return <Shell>
        <main className="fn-main"><Head eyebrow="Flashcards" title="Flip, mark, move on" sub="Each card is one of the bank's questions. Read it, think, then flip to the answer and the short reason." /><div className="fn-main-inner fn-narrow">
            <div className="fn-tools">
                <div className="fn-tools-row">
                    <select className="fn-select" value={subject} onChange={(e) => changeFilter(() => setSubject(e.target.value))} aria-label="Subject">
                        <option value="all">All subjects ({Q.length})</option>
                        {TOPICS.map((t) => <option key={t.n} value={t.n}>{t.n} ({countBy(t.n)})</option>)}
                    </select>
                    <div className="fn-seg" role="group" aria-label="Which cards">
                        <button type="button" className={mode === 'all' ? 'is-on' : ''} onClick={() => changeFilter(() => setMode('all'))}>All</button>
                        <button type="button" className={mode === 'todo' ? 'is-on' : ''} onClick={() => changeFilter(() => setMode('todo'))}>Not known</button>
                        <button type="button" className={mode === 'saved' ? 'is-on' : ''} onClick={() => changeFilter(() => setMode('saved'))}>Saved</button>
                    </div>
                </div>
                <p className="fn-tools-count">Known {knownN} · Not yet {unsureN} · {Math.max(0, total - knownN - unsureN)} unmarked. Marks last for this visit.</p>
            </div>
            {!q ? <div className="fn-empty">
                <p>{mode === 'saved' ? 'No saved questions in this deck yet. Use Save on any card or question.' : 'Every card in this deck is marked known. Nice. Pick another subject or show all cards.'}</p>
                {mode !== 'all' ? <button type="button" className="fn-btn fn-btn-sm" onClick={() => changeFilter(() => setMode('all'))}>Show all cards</button> : null}
            </div> : <React.Fragment>
                <div className="fn-flash-top"><span className="fn-exam-q">Card {at + 1} of {deck.length}</span>
                    <button type="button" className={`fn-save${saved ? ' is-on' : ''}`} aria-pressed={saved} onClick={() => sess.toggle(q.i)}><Mark on={saved} />{saved ? 'Saved' : 'Save'}</button></div>
                <Bar pct={((at + 1) / deck.length) * 100} />
                <article className={`fn-flash${flip ? ' is-back' : ''}`} aria-live="polite">
                    <span className="fn-chip">{q.t} · {LEVEL_NAME[q.l]}</span>
                    {!flip ? <React.Fragment>
                        <p className="fn-flash-label">Question</p>
                        <p className="fn-flash-q">{q.s}</p>
                    </React.Fragment> : <React.Fragment>
                        <p className="fn-flash-label">Answer</p>
                        <p className="fn-flash-a">{q.o[q.k]}</p>
                        <p className="fn-flash-label">Why</p>
                        <p className="fn-flash-why">{q.r}</p>
                        {q.as ? <div className="fn-flash-ar" dir="rtl" lang="ar" translate="no"><p>{q.ao[q.k]}</p><p>{q.ar}</p></div> : null}
                    </React.Fragment>}
                </article>
                {!flip
                    ? <button type="button" className="fn-btn fn-flash-flip" onClick={() => setFlip(true)}>Flip to see the answer</button>
                    : <div className="fn-flash-mark">
                        <button type="button" className="fn-btn fn-btn-line" onClick={() => choose('u')}>Not yet</button>
                        <button type="button" className="fn-btn" onClick={() => choose('k')}>I know this</button>
                    </div>}
                <div className="fn-pager">
                    <button type="button" className="fn-btn fn-btn-line fn-btn-sm" disabled={at <= 0} onClick={() => move(at - 1)}>Previous</button>
                    {flip ? <button type="button" className="fn-ar-btn fn-nomargin" onClick={() => setFlip(false)}>Back to question</button> : <span className="fn-pager-n">{knownN} known</span>}
                    <button type="button" className="fn-btn fn-btn-line fn-btn-sm" disabled={at >= deck.length - 1} onClick={() => move(at + 1)}>Skip</button>
                </div>
                {(knownN + unsureN) > 0 ? <button type="button" className="fn-ar-btn" onClick={() => { sess.clearMarks(); setI(0); }}>Clear my marks</button> : null}
            </React.Fragment>}
        </div></main>
    </Shell>;
}

/* ── dictionary ─────────────────────────────────────────── */
const DICT_SUBJECTS = Array.from(new Set(DICT.map((d) => d.s))).sort();

function DictionaryPage() {
    const [text, setText] = React.useState('');
    const [subject, setSubject] = React.useState('all');
    const [limit, setLimit] = React.useState(30);
    const [open, setOpen] = React.useState<string | null>(null);
    const term = text.trim().toLowerCase();
    const found = DICT.filter((d) => (subject === 'all' || d.s === subject) && (!term || (d.e + ' ' + d.a + ' ' + d.d).toLowerCase().indexOf(term) !== -1));
    const shown = found.slice(0, limit);
    const upd = (fn: () => void) => { fn(); setLimit(30); setOpen(null); };
    return <Shell>
        <main className="fn-main"><Head eyebrow="Medical dictionary" title="Look up a term" sub={`${DICT.length} terms taken from the questions in the bank, each with a short definition and an Arabic meaning.`} /><div className="fn-main-inner fn-narrow">
            <div className="fn-tools">
                <input className="fn-input" type="search" placeholder="Search a term, in English or Arabic" value={text} onChange={(e) => upd(() => setText(e.target.value))} aria-label="Search the dictionary" />
                <div className="fn-tools-row">
                    <select className="fn-select" value={subject} onChange={(e) => upd(() => setSubject(e.target.value))} aria-label="Subject">
                        <option value="all">All subjects</option>
                        {DICT_SUBJECTS.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                </div>
                <p className="fn-tools-count">{found.length === 0 ? 'No terms match.' : `${shown.length} of ${found.length} terms`}</p>
            </div>
            <ul className="fn-dict">
                {shown.map((d) => <li key={d.e} className="fn-dict-item">
                    <div className="fn-dict-top"><h3 className="fn-dict-term">{d.e}</h3><span className="fn-dict-ar" dir="rtl" lang="ar" translate="no">{d.a}</span></div>
                    <p className="fn-dict-def">{d.d}</p>
                    <div className="fn-dict-meta">
                        <span className="fn-chip">Most used in {d.s}</span>
                        <button type="button" className="fn-ar-btn fn-nomargin" aria-expanded={open === d.e} onClick={() => setOpen(open === d.e ? null : d.e)}>{open === d.e ? 'Hide' : `Used in ${d.c} question${d.c === 1 ? '' : 's'}`}</button>
                    </div>
                    {open === d.e ? <div className="fn-dict-qs">
                        <ul>{d.q.slice(0, 4).map((id) => <li key={id}>{Q[QBYID[id]].s}</li>)}</ul>
                        <Link className="fn-btn fn-btn-sm" to="/bank" onClick={() => { preset.ids = d.q; preset.label = d.e; }}>Practise {d.c} question{d.c === 1 ? '' : 's'}</Link>
                    </div> : null}
                </li>)}
            </ul>
            {found.length > shown.length ? <div className="fn-actions"><button type="button" className="fn-btn fn-btn-line" onClick={() => setLimit(limit + 30)}>Show 30 more</button></div> : null}
            <p className="fn-note">Short general definitions for study. For exact wording and doses, use your course book or your hospital's protocol.</p>
        </div></main>
    </Shell>;
}

/* ── daily quiz ─────────────────────────────────────────── */
function TelegramCard() {
    const [handle, setHandle] = React.useState(() => { try { return window.localStorage.getItem('fn.tg') || ''; } catch (_e) { return ''; } });
    const [saved, setSaved] = React.useState(false);
    const save = () => { try { window.localStorage.setItem('fn.tg', handle.trim()); } catch (_e) { /* ignore */ } setSaved(true); };
    return <div className="fn-card fn-tg">
        <h2 className="fn-h3 fn-tight">Get the daily quiz on Telegram</h2>
        <p className="fn-sub">So you do not have to open the site to keep the streak going.</p>
        <div className="fn-redeem-row">
            <label className="fn-field"><span>Your Telegram username</span><input className="fn-input" value={handle} placeholder="@yourname" onChange={(e) => { setHandle(e.target.value); setSaved(false); }} /></label>
            <button type="button" className="fn-btn" disabled={!handle.trim()} onClick={save}>{saved ? 'Saved' : 'Turn it on'}</button>
        </div>
        <p className="fn-tools-count">{saved ? 'Saved on this device. ' : ''}Sending starts when the founder connects the Telegram bot to the database; until then nothing is sent.</p>
    </div>;
}

function DailyPage() {
    const sess = React.useContext(SessionCtx);
    const premium = usePremium();
    const { save } = React.useContext(ProgressCtx);
    const day = todayKey();
    const count = useDailyCount();
    const idxs = React.useMemo(() => quizIndices(day, count), [day, count]);
    const nice = new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    const done = idxs.filter((_q, i) => sess.daily[quizKey(day, i)] !== undefined).length;
    const right = idxs.filter((q, i) => sess.daily[quizKey(day, i)] === Q[q].k).length;
    const finished = done === idxs.length;
    const pick = (i: number, idx: number, k: number) => {
        if (sess.daily[quizKey(day, i)] !== undefined) return;
        sess.setDaily(quizKey(day, i), k);
        save([{ idx, ok: k === Q[idx].k }]);
        db.saveDailyAnswer(day, i, Q[idx].i, k === Q[idx].k);
    };
    return <Shell>
        <main className="fn-main"><Head eyebrow="Daily quiz" title="Today's quiz" sub={`${idxs.length} questions, the same for everyone. ${nice}. A new quiz at midnight, Cairo time.`} /><div className="fn-main-inner fn-narrow">
            <div className="fn-quiz-bar">
                <div className="fn-quiz-top"><strong>{done} of {idxs.length} answered</strong><span>{done ? `${right} right` : 'Answer them in any order'}</span></div>
                <Bar pct={idxs.length ? Math.round((done / idxs.length) * 100) : 0} />
            </div>
            {idxs.map((idx, i) => <QCard key={quizKey(day, i)} q={Q[idx]} num={i + 1} picked={sess.daily[quizKey(day, i)]} onPick={(k) => pick(i, idx, k)} />)}
            {finished ? <div className="fn-next">
                <p><strong>{right} of {idxs.length} right today.</strong> {right === idxs.length ? 'Every one correct.' : 'The reasons under each question are the part worth keeping.'}</p>
                {premium ? <div className="fn-actions">
                    <Link className="fn-btn fn-btn-sm" to="/bank" onClick={() => { preset.subject = Q[idxs[0]].t; }}>More {Q[idxs[0]].t}</Link>
                    <Link className="fn-btn fn-btn-line fn-btn-sm" to="/flashcards">Flashcards</Link>
                </div> : <div className="fn-actions"><Link className="fn-btn fn-btn-sm" to="/plan">Unlock the rest</Link></div>}
            </div> : null}
            <p className="fn-note">Every answer you give is saved to your account, so your score follows you to any device you sign in on.</p>
            <TelegramCard />
        </div></main>
    </Shell>;
}

/* ── saved ──────────────────────────────────────────────── */
function SavedPage() {
    const sess = React.useContext(SessionCtx);
    const { save } = React.useContext(ProgressCtx);
    const [picks, setPicks] = React.useState<Record<string, number>>({});
    const list = sess.bm.map((id) => QBYID[id]).filter((n) => n !== undefined);
    return <Shell>
        <main className="fn-main"><Head eyebrow="Saved" title="Saved questions" sub="Questions you saved with the Save button. They are kept on your account, so the same list is here on any phone you sign in on." /><div className="fn-main-inner fn-narrow">
            {list.length === 0 ? <div className="fn-empty">
                <p>Nothing saved yet. Tap Save on any question, card or a quiz question to keep it here.</p>
                <Link className="fn-btn" to="/bank">Go to questions</Link>
            </div> : <div className="fn-list">
                {list.map((n) => <QCard key={Q[n].i} q={Q[n]} picked={picks[Q[n].i]} onPick={(k) => { if (picks[Q[n].i] !== undefined) return; setPicks({ ...picks, [Q[n].i]: k }); save([{ idx: n, ok: k === Q[n].k }]); }} />)}
            </div>}
        </div></main>
    </Shell>;
}

/* ── profile: what the account has recorded ─────────────── */
function ProfilePage() {
    const sess = React.useContext(SessionCtx);
    const { m, p } = React.useContext(ProgressCtx);
    const dailyCount = useDailyCount();
    const ids = Object.keys(m).filter((id) => QBYID[id] !== undefined);
    const right = ids.filter((id) => m[id] === '1').length;
    const by: Record<string, [number, number]> = {};
    ids.forEach((id) => { const t = Q[QBYID[id]].t; by[t] = by[t] || [0, 0]; by[t][1] += 1; if (m[id] === '1') by[t][0] += 1; });
    const rows = Object.keys(by).map((t) => ({ t, c: by[t][0], n: by[t][1], pct: Math.round((by[t][0] / by[t][1]) * 100) })).sort((a, b) => a.pct - b.pct || b.n - a.n);
    const weakest = rows.filter((r) => r.n >= 2)[0];
    const marks = Object.keys(sess.marks);
    const known = marks.filter((id) => sess.marks[id] === 'k').length;
    const day = todayKey();
    const quiz = quizIndices(day, dailyCount);
    const quizDone = quiz.filter((_q, i) => sess.daily[quizKey(day, i)] !== undefined).length;
    const quizRight = quiz.filter((q, i) => sess.daily[quizKey(day, i)] === Q[q].k).length;
    return <Shell>
        <main className="fn-main"><Head eyebrow="Profile" title="Your profile" sub="What your account has recorded so far." /><div className="fn-main-inner fn-narrow">
            <div className="fn-stats">
                <div className="fn-stat"><span className="fn-stat-n">{ids.length}</span><span className="fn-stat-l">{ids.length === 1 ? 'question answered' : 'questions answered'}</span></div>
                <div className="fn-stat"><span className="fn-stat-n">{ids.length ? `${Math.round((right / ids.length) * 100)}%` : '-'}</span><span className="fn-stat-l">score ({right} right)</span></div>
                <div className="fn-stat"><span className="fn-stat-n">{sess.bm.length}</span><span className="fn-stat-l">saved questions</span></div>
            </div>
            <div className="fn-stats">
                <div className="fn-stat"><span className="fn-stat-n">{known}<small> / {marks.length}</small></span><span className="fn-stat-l">flashcards known</span></div>
                <div className="fn-stat"><span className="fn-stat-n">{quizDone}<small> / {quiz.length}</small></span><span className="fn-stat-l">today's quiz{quizDone ? ` (${quizRight} right)` : ''}</span></div>
                <div className="fn-stat"><span className="fn-stat-n">{p.e.length}</span><span className="fn-stat-l">exams recorded</span></div>
            </div>
            {weakest ? <div className="fn-next"><p><strong>Weakest subject so far: {weakest.t}</strong> ({weakest.c} of {weakest.n} right).</p>
                <Link className="fn-btn fn-btn-sm" to="/bank" onClick={() => { preset.subject = weakest.t; }}>Practise it</Link></div>
                : <div className="fn-next"><p>{ids.length ? 'Answer at least two questions in a subject to see your weakest one.' : 'Answer some questions and your weakest subject shows up here.'}</p>
                    <Link className="fn-btn fn-btn-sm" to="/bank">Start</Link></div>}
            {rows.length ? <React.Fragment>
                <h2 className="fn-h3">By subject, weakest first</h2>
                <ul className="fn-sw">
                    {rows.map((r) => <li key={r.t}><div className="fn-sw-top"><span className="fn-sw-name">{r.t}</span><span className="fn-sw-n">{r.c} of {r.n} right</span></div><Bar pct={r.pct} /></li>)}
                </ul>
            </React.Fragment> : null}
            <h2 className="fn-h3">Saved questions</h2>
            {sess.bm.length === 0 ? <p className="fn-sub">None yet. Use Save on any question.</p> : <React.Fragment>
                <ul className="fn-saved-list">
                    {sess.bm.slice(0, 6).map((id) => <li key={id}><span className="fn-chip">{Q[QBYID[id]].t}</span><span>{Q[QBYID[id]].s}</span></li>)}
                </ul>
                <div className="fn-actions"><Link className="fn-btn fn-btn-sm" to="/saved">Open saved questions ({sess.bm.length})</Link></div>
            </React.Fragment>}
            <div className="fn-actions fn-profile-links">
                <Link className="fn-btn fn-btn-line fn-btn-sm" to="/progress">Exam history</Link>
                <Link className="fn-btn fn-btn-line fn-btn-sm" to="/subjects">Subjects</Link>
                <Link className="fn-btn fn-btn-line fn-btn-sm" to="/account">My account</Link>
            </div>
            <p className="fn-note">Answers, exam scores and saved questions are kept on your account, so they follow you to any device you sign in on. Flashcard marks last for this visit.</p>
        </div></main>
    </Shell>;
}

/* ── visits ─────────────────────────────────────────────── */
function VisitTracker() {
    const loc = useLocation();
    const { user } = useAuth();
    React.useEffect(() => {
        if (__ADMIN__ && loc.pathname.indexOf('/admin') === 0) return;
        db.logVisit({ t: Date.now(), v: db.visitorId(), u: user ? user.id : undefined, p: loc.pathname });
    }, [loc.pathname, user ? user.id : '']);
    return null;
}


/* ── register / sign in ─────────────────────────────────── */
function RegisterPage() {
    const auth = useAuth(); const nav = useNavigate();
    const [f, setF] = React.useState({ first: '', family: '', email: '', pw: '', pw2: '' });
    const [err, setErr] = React.useState(''); const [busy, setBusy] = React.useState(false);
    const set = (k: string, v: string) => setF({ ...f, [k]: v });
    const submit = async (e: React.FormEvent) => {
        e.preventDefault(); setErr('');
        if (f.pw !== f.pw2) { setErr('The two passwords do not match.'); return; }
        setBusy(true); const r = await auth.register(f.first, f.family, f.email, f.pw); setBusy(false);
        if (r) setErr(r); else nav('/start');
    };
    return <Shell>
        <main className="fn-main"><Head eyebrow="Create an account" title="Join Future Nurse" sub="Free. First name, family name, email and a password." /><div className="fn-main-inner fn-narrow">
            <form className="fn-form" onSubmit={submit}>
                <div className="fn-form-row">
                    <label className="fn-field"><span>First name</span><input className="fn-input" autoComplete="given-name" value={f.first} onChange={(e) => set('first', e.target.value)} required /></label>
                    <label className="fn-field"><span>Family name</span><input className="fn-input" autoComplete="family-name" value={f.family} onChange={(e) => set('family', e.target.value)} required /></label>
                </div>
                <label className="fn-field"><span>Email</span><input className="fn-input" type="email" autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} required /></label>
                <label className="fn-field"><span>Password (8 or more characters)</span><input className="fn-input" type="password" autoComplete="new-password" value={f.pw} onChange={(e) => set('pw', e.target.value)} required /></label>
                <label className="fn-field"><span>Repeat the password</span><input className="fn-input" type="password" autoComplete="new-password" value={f.pw2} onChange={(e) => set('pw2', e.target.value)} required /></label>
                {err ? <p className="fn-error" role="alert">{err}</p> : null}
                <button type="submit" className="fn-btn" disabled={busy}>{busy ? 'Creating...' : 'Create my account'}</button>
                <p className="fn-tools-count">Premium is not something you sign up for. It is given by the founder with an invitation code.</p>
                <p className="fn-tools-count">Already registered? <Link to="/login">Sign in</Link></p>
            </form>
        </div></main>
    </Shell>;
}

function LoginPage() {
    const auth = useAuth(); const nav = useNavigate();
    const [f, setF] = React.useState({ email: '', pw: '' }); const [err, setErr] = React.useState(''); const [busy, setBusy] = React.useState(false);
    /* Forgotten password files a request for the founder instead of sending mail, then waits:
       the card below watches for the link and moves to the set-password screen by itself. */
    const [forgot, setForgot] = React.useState(false);
    const rw = useResetWait();
    React.useEffect(() => { if (rw.wait) setForgot(true); }, [rw.wait]);
    const ask = async (e: React.FormEvent) => {
        e.preventDefault(); setErr(''); setBusy(true);
        await rw.start(f.email);
        setBusy(false);
    };
    if (forgot) return <Shell>
        <main className="fn-main"><Head eyebrow="Sign in" title={rw.wait ? 'Waiting for your link' : 'Forgotten your password?'} sub={rw.wait ? undefined : 'Write the email on your account. Ask your teacher for the link: he sends it to you himself.'} /><div className="fn-main-inner fn-narrow">
            {rw.wait ? <WaitCard email={rw.wait.email} checking={rw.checking} checkedAt={rw.checkedAt} onCheck={() => { void rw.look(rw.wait!); }} onClear={rw.clear} /> : <form className="fn-form" onSubmit={ask}>
                <label className="fn-field"><span>Email on your account</span><input className="fn-input" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
                {err ? <p className="fn-error" role="alert">{err}</p> : null}
                <button type="submit" className="fn-btn" disabled={busy}>{busy ? 'Sending...' : 'Ask my teacher for the link'}</button>
                <button type="button" className="fn-btn fn-btn-line" onClick={() => setForgot(false)}>Back to sign in</button>
            </form>}
        </div></main>
    </Shell>;
    const submit = async (e: React.FormEvent) => { e.preventDefault(); setErr(''); setBusy(true); const r = await auth.login(f.email, f.pw); setBusy(false); if (r) setErr(r); else nav('/account'); };
    return <Shell>
        <main className="fn-main"><Head eyebrow="Sign in" title="Welcome back" sub="Your progress, certificates and saved questions are on your account." /><div className="fn-main-inner fn-narrow">
            <form className="fn-form" onSubmit={submit}>
                <label className="fn-field"><span>Email</span><input className="fn-input" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
                <label className="fn-field"><span>Password</span><input className="fn-input" type="password" autoComplete="current-password" value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} required /></label>
                {err ? <p className="fn-error" role="alert">{err}</p> : null}
                <button type="submit" className="fn-btn" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
                <button type="button" className="fn-btn fn-btn-line" onClick={() => { setErr(''); setForgot(true); }}>Forgotten your password?</button>
                <p className="fn-tools-count">New here? <Link to="/register">Create an account</Link></p>
            </form>
        </div></main>
    </Shell>;
}

function AccountPage() {
    const auth = useAuth(); const { user } = auth; const nav = useNavigate();
    const [code, setCode] = React.useState(''); const [msg, setMsg] = React.useState('');
    if (!user) return <Shell><main className="fn-main"><Head eyebrow="Account" title="Sign in first" /><div className="fn-main-inner fn-narrow"><div className="fn-empty"><p>You are not signed in.</p><div className="fn-actions"><Link className="fn-btn" to="/login">Sign in</Link><Link className="fn-btn fn-btn-line" to="/register">Create an account</Link></div></div></div></main></Shell>;
    const mine = db.certs().filter((c) => c.uid === user.id).sort((a, b) => b.t - a.t);
    return <Shell>
        <main className="fn-main"><Head eyebrow="My account" title={`${user.first} ${user.family}`} sub={user.email} /><div className="fn-main-inner fn-narrow">
            <div className="fn-stats">
                <div className="fn-stat"><span className="fn-stat-n">{user.premium ? 'Premium' : 'Free'}</span><span className="fn-stat-l">your plan</span></div>
                {user.premium ? <div className="fn-stat"><span className="fn-stat-n">{mine.length}</span><span className="fn-stat-l">certificates</span></div> : null}
                <div className="fn-stat"><span className="fn-stat-n">{fmtDate(user.createdAt)}</span><span className="fn-stat-l">joined</span></div>
            </div>
            {!user.premium ? <div className="fn-card fn-redeem">
                <h2 className="fn-h3 fn-tight">Have a premium invitation code?</h2>
                <p className="fn-sub">Premium is granted by the founder. Enter the code you were given.</p>
                <div className="fn-redeem-row">
                    <label className="fn-field"><span>Invitation code</span><input className="fn-input" value={code} placeholder="FN-XXXX-XXXX" onChange={(e) => setCode(e.target.value)} /></label>
                    <button type="button" className="fn-btn" onClick={async () => { const r = await auth.redeem(code); setMsg(r === 'ok' ? 'Premium is on for your account.' : r === 'used' ? 'That code was already used.' : 'That code is not valid.'); }}>Redeem</button>
                </div>
                {msg ? <p className="fn-tools-count" role="status">{msg}</p> : null}
            </div> : <div className="fn-next"><p><strong>Premium is on.</strong> Premium-only videos and notes are open to you.</p></div>}
            {user.premium ? <React.Fragment>
                <h2 className="fn-h3">Certificates</h2>
                {mine.length === 0 ? <p className="fn-sub">None yet. Finish a practice exam and a certificate is offered on the results page.</p> : <ul className="fn-recent">
                    {mine.map((c) => <li key={c.id}><span>{fmtDate(c.t)} · {c.mode}</span><span><Link to={`/certificate/${c.id}`}>{c.c}/{c.n} · open</Link></span></li>)}
                </ul>}
            </React.Fragment> : null}
            <div className="fn-actions">
                <Link className="fn-btn fn-btn-line fn-btn-sm" to="/subscription">My subscription</Link>
                <Link className="fn-btn fn-btn-line fn-btn-sm" to="/payments">Payment history</Link>
                {user.premium ? <Link className="fn-btn fn-btn-line fn-btn-sm" to="/premium">Premium dashboard</Link> : null}
                <Link className="fn-btn fn-btn-line fn-btn-sm" to="/pricing">About premium</Link>
                <Link className="fn-btn fn-btn-line fn-btn-sm" to="/progress">{user.premium ? 'Exam history' : 'My progress'}</Link>
                <button type="button" className="fn-btn fn-btn-line fn-btn-sm" onClick={() => { auth.logout(); nav('/'); }}>Sign out</button>
            </div>
            <p className="fn-note">Your progress is saved to your account.</p>
        </div></main>
    </Shell>;
}

/* ── my mistakes ────────────────────────────────────────── */
function MistakesPage() {
    const { p } = React.useContext(ProgressCtx);
    const nav = useNavigate();
    const ids = p.s.split('').map((c, i) => (c === '2' && Q[i] ? Q[i].i : '')).filter((x) => x !== '');
    const list = ids.map((id) => Q[QBYID[id]]);
    return <Shell>
        <main className="fn-main"><Head eyebrow="My mistakes" title="The ones you got wrong" sub="Every question you answered wrong, kept here until you get it right." /><div className="fn-main-inner fn-narrow">
            {list.length === 0 ? <div className="fn-empty"><p>Nothing here yet. Questions you get wrong in the bank or in an exam collect on this page.</p><Link className="fn-btn" to="/bank">Go to questions</Link></div> : <React.Fragment>
                <div className="fn-actions fn-actions-top">
                    <button type="button" className="fn-btn" onClick={() => { preset.ids = ids; preset.label = 'My mistakes'; preset.subject = 'all'; nav('/exam'); }}>Practise these {list.length} in an exam</button>
                </div>
                <ul className="fn-list fn-nolist">{list.map((q) => <li key={q.i}><QCard q={q} /></li>)}</ul>
            </React.Fragment>}
        </div></main>
    </Shell>;
}

/* ── first minute: one real question, fully explained ───── */
function StartPage() {
    const nav = useNavigate();
    const first = React.useMemo(() => {
        const free = Q.filter((q) => FREE_IDS.has(q.i) && q.as);
        return free[Math.floor(Math.random() * Math.min(free.length, 40))] || Q[0];
    }, []);
    const [picked, setPicked] = React.useState<number | null>(null);
    return <Shell>
        <main className="fn-main"><div className="fn-main-inner fn-narrow">
            <h1 className="fn-land-title fn-start-title">Try one.</h1>
            <QCard q={first} compact picked={picked === null ? undefined : picked} onPick={(k) => setPicked(k)}
                cta={<button type="button" className="fn-btn fn-land-cta fn-start-cta" onClick={() => nav('/plan')}>Continue</button>} />
        </div></main>
    </Shell>;
}

/* ── the attempt sheet: a printable PDF of one quiz or exam ───── */
function AttemptButton({ title, items }: { title: string; items: import('./attempt').AttemptItem[] }) {
    /* Free for everyone: it is the student's own result, not our content. */
    const { user } = useAuth();
    const nav = useNavigate();
    const make = () => {
        saveAttempt({ title, when: Date.now(), name: user ? `${user.first} ${user.family}`.trim() : 'Student', items });
        nav('/attempt');
    };
    return <div className="fn-actions"><button type="button" className="fn-btn" onClick={make}>Download the PDF of this attempt</button></div>;
}

function AttemptPage() {
    const a = loadAttempt();
    if (!a) return <Shell><main className="fn-main"><Head eyebrow="Attempt" title="Nothing to print" sub="Finish a quiz or an exam first." /><div className="fn-main-inner fn-narrow"><Link className="fn-btn" to="/">Back to the app</Link></div></main></Shell>;
    const right = a.items.filter((i) => i.chosen === i.correct).length;
    const wrong = a.items.filter((i) => i.chosen !== i.correct).length;
    const pct = a.items.length ? Math.round((right / a.items.length) * 100) : 0;
    const letter = (k: number) => (k >= 0 ? String.fromCharCode(65 + k) : '—');
    const mistakes = a.items.filter((i) => i.chosen !== i.correct);
    return <div className="fn-sheet">
        <div className="fn-sheet-actions">
            <button type="button" className="fn-btn fn-btn-sm" onClick={() => window.print()}>Download the PDF</button>
            <Link className="fn-filerow-a" to="/fundamentals">Back to the topics</Link>
        </div>
        <header className="fn-sheet-head">
            <p className="fn-sheet-brand">Future Nurse</p>
            <p className="fn-sheet-title">{a.title}</p>
            <p className="fn-sheet-meta">{fmtDate(a.when)} · {a.name}</p>
        </header>
        <section className="fn-sheet-sum">
            <p><strong>{pct}%</strong> · {right} right · {wrong} wrong · {a.items.length} questions</p>
            <p className="fn-tools-count">Free for everyone, with or without an account. On a phone the print sheet offers Save to Files, which keeps it as a PDF.</p>
        </section>
        <ol className="fn-sheet-list">
            {a.items.map((it, n) => <li key={n} className="fn-sheet-q">
                <p className="fn-sheet-stem">{n + 1}. {it.stem}</p>
                {it.arStem ? <p className="fn-sheet-ar" dir="rtl" lang="ar" translate="no">{it.arStem}</p> : null}
                <ul className="fn-sheet-opts">
                    {it.options.map((o, k) => <li key={k} className={k === it.correct ? 'is-right' : k === it.chosen ? 'is-wrong' : ''}>
                        <span className="fn-sheet-letter">{letter(k)}</span>{o}
                        {it.arOptions[k] ? <span className="fn-sheet-ar" dir="rtl" lang="ar" translate="no"> {it.arOptions[k]}</span> : null}
                    </li>)}
                </ul>
                <p className={it.chosen === it.correct ? 'fn-sheet-mark fn-sheet-ok' : 'fn-sheet-mark fn-sheet-no'}>
                    {it.chosen === it.correct
                        ? `Your answer: ${letter(it.chosen)} (correct)`
                        : it.chosen < 0 ? `Not answered · correct: ${letter(it.correct)}` : `Your answer: ${letter(it.chosen)} (wrong) · correct: ${letter(it.correct)}`}
                </p>
                {it.why ? <p className="fn-sheet-why">{it.why}</p> : null}
                {it.arWhy ? <p className="fn-sheet-ar" dir="rtl" lang="ar" translate="no">{it.arWhy}</p> : null}
                {/* the reason for every option the question offered, right and wrong */}
                <ul className="fn-sheet-reasons">
                    {it.options.map((o, k) => {
                        const reason = k === it.correct ? it.why : (it.wrongs[k] || '');
                        if (!reason) return null;
                        return <li key={k} className={k === it.correct ? 'is-right' : ''}>
                            <span className="fn-sheet-letter">{letter(k)}</span>{reason}
                            {it.arWrongs[k] ? <span className="fn-sheet-ar" dir="rtl" lang="ar" translate="no"> {it.arWrongs[k]}</span> : null}
                        </li>;
                    })}
                </ul>
            </li>)}
        </ol>
        <section className="fn-sheet-revise">
            <h2>To revise: the questions you got wrong</h2>
            {mistakes.length === 0 ? <p>Nothing wrong in this attempt.</p> : <ol>
                {mistakes.map((it, n) => <li key={n}>{it.stem} <span className="fn-sheet-mark fn-sheet-no">correct: {letter(it.correct)}</span></li>)}
            </ol>}
        </section>
    </div>;
}

/* ── certificate ────────────────────────────────────────── */
function CertButton({ mode, c, n }: { mode: string; c: number; n: number }) {
    const { user } = useAuth(); const nav = useNavigate(); const [made, setMade] = React.useState('');
    const premium = usePremium();
    if (!premium) return <div className="fn-next"><p><strong>Certificate of completion</strong> comes with premium. It prints in your name with the subject and your score.</p><Link className="fn-btn fn-btn-sm" to="/plan">See premium</Link></div>;
    if (!user) return <div className="fn-next"><p>Create a free account to get a certificate for this exam.</p><Link className="fn-btn fn-btn-sm" to="/register">Create account</Link></div>;
    if (c === 0) return <div className="fn-next"><p>A certificate is offered once you have answered at least one question in the exam.</p></div>;
    /* The pass mark: 70% of the questions, on every kind of exam, the mixed 50-question one
       included. Below it no certificate is offered and the screen says why. */
    const PASS = 70;
    const pct = n ? Math.round((c / n) * 100) : 0;
    if (pct < PASS) return <div className="fn-next">
        <p><strong>{pct}%.</strong> The pass mark is {PASS}%, so no certificate this time.</p>
        <p className="fn-tools-count">You scored {c} out of {n}. Take the exam again when you are ready.</p>
    </div>;
    const make = () => {
        const id = made || `FC-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
        if (!made) { db.saveCerts([...db.certs(), { id, uid: user.id, name: `${user.first} ${user.family}`, t: Date.now(), mode, c, n }]); setMade(id); }
        nav(`/certificate/${id}`);
    };
    return <div className="fn-next"><p><strong>Certificate of completion</strong> for this exam, in your name.</p><button type="button" className="fn-btn fn-btn-sm" onClick={make}>{made ? 'Open certificate' : 'Get my certificate'}</button></div>;
}

function CertificatePage() {
    const { id } = useParams(); const { user } = useAuth();
    const cert = db.certs().find((c) => c.id === id);
    if (!cert || !user || (user.id !== cert.uid && user.role !== ADMIN_ROLE)) return <Shell><main className="fn-main"><Head eyebrow="Certificate" title="Not found" /><div className="fn-main-inner fn-narrow"><div className="fn-empty"><p>This certificate is not available. Sign in to the account it was issued to.</p><Link className="fn-btn" to="/login">Sign in</Link></div></div></main></Shell>;
    const pct = Math.round((cert.c / cert.n) * 100);
    return <Shell>
        <main className="fn-main fn-certmain"><div className="fn-main-inner">
            <div className="fn-cert" id="certificate">
                <p className="fn-cert-brand">Future Nurse</p>
                <p className="fn-cert-kicker">Certificate of completion</p>
                <p className="fn-cert-small">This certifies that</p>
                <p className="fn-cert-name">{cert.name}</p>
                <p className="fn-cert-small">completed a practice exam on the Future Nurse platform</p>
                <p className="fn-cert-detail">{cert.mode} · {cert.c} of {cert.n} correct ({pct}%)</p>
                <div className="fn-cert-foot">
                    <div><p className="fn-cert-line" /><p className="fn-cert-small">Ziad Elmongy, Founder</p></div>
                    <div><p className="fn-cert-date">{fmtDate(cert.t)}</p><p className="fn-cert-small">Certificate {cert.id}</p></div>
                </div>
                <p className="fn-cert-fine">A record of practice, not an accredited qualification. It is not issued by a university or a nursing council.</p>
            </div>
            <div className="fn-actions fn-noprint"><button type="button" className="fn-btn" onClick={() => window.print()}>Print or save as PDF</button><Link className="fn-btn fn-btn-line" to="/account">My account</Link></div>
        </div></main>
    </Shell>;
}

/* ── specialties ────────────────────────────────────────── */
/* One generated hero image per specialty, the same set: one object, one navy-to-teal ground,
   one camera. A specialty added from the control room has no image yet, so its card keeps the
   plain ground rather than borrowing someone else's picture. */

/* ── one illustrated question, exactly as a student meets it ──
   A preview page: the adult health volume's question 8 with its wound illustration,
   drawn with the same card, the same options and the same reasons as the bank, so
   what is on this page is what the bank will look like once questions carry pictures. */
const Q8: BankQ = {
    i: 'ah008', t: 'Perioperative care', l: 'medium',
    s: 'Which sign suggests a wound infection after surgery?',
    o: [
        'A pulse of 122 with a blood pressure of 92/58 and cold hands.',
        'No urine passed for nine hours with a full bladder and a swollen lower abdomen.',
        'Increasing pain, redness, warmth and discharge with a fever.',
        'A dressing soaked through with fresh blood and a pulse that is rising.',
    ],
    k: 2,
    r: 'These signs suggest infection, so they are reported and the wound reviewed.',
    n: [
        'A fast pulse with a low pressure and cold hands is lost volume, and the wound is not what is causing it.',
        'Nine hours without urine and a full bladder is retention, which sits low in the abdomen and not in the wound.',
        '',
        'Fresh blood through the dressing is bleeding, which is a different problem from infection.',
    ],
    as: '', ao: [], ar: '', an: [],
};

function PreviewPage() {
    const [picked, setPicked] = React.useState<number | undefined>(undefined);
    return <Shell>
        <main className="fn-main"><Head eyebrow="Question bank" title="One question, illustrated" sub="Adult Health and Medical-Surgical Nursing, question 8. Tap an answer to see the reason." /><div className="fn-main-inner fn-narrow">
            <QCard q={Q8} num={8} picked={picked} onPick={(k) => setPicked(k)} figure={
                <figure className="fn-qfig">
                    <img src={q8Wound} alt="Cross-section of a sutured surgical wound with red, inflamed skin edges and discharge in the deeper layers." width={900} height={900} loading="lazy" decoding="async" />
                    <figcaption className="fn-qfig-cap">A sutured surgical wound, in section.</figcaption>
                </figure>
            } />
        </div></main>
    </Shell>;
}

const SPEC_IMG: Record<string, string> = {
    foundations: specFoundations,
    adult: specAdult,
    family: specFamily,
    mental: specMental,
    older: specOlder,
    critical: specCritical,
    community: specCommunity,
    practice: specPractice,
};

function SpecialtiesPage() {
    const premium = usePremium();
    const [sel, setSel] = React.useState(0);
    const rail = React.useRef<HTMLDivElement>(null);
    const at = Math.min(sel, SPECS.length - 1);
    const sp = SPECS[at];
    /* wrap around, so both arrows always do something */
    const go = (n: number) => {
        const i = (n + SPECS.length) % SPECS.length;
        setSel(i);
        const box = rail.current;
        const card = box && box.children[i] as HTMLElement | undefined;
        /* scrollIntoView follows the page's own direction, so this centres the card in Arabic too */
        if (card) card.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    };
    /* a swipe is a choice too: whichever card settles in the middle is the selected one,
       so the name, the Arabic and the pill always describe the card you are looking at.
       Geometry, not scrollLeft, because Arabic scrolls the other way. */
    React.useEffect(() => {
        const box = rail.current;
        if (!box) return;
        let timer = 0;
        const settle = () => {
            const mid = box.getBoundingClientRect().left + box.clientWidth / 2;
            let best = 0, bestGap = Infinity;
            Array.from(box.children).forEach((el, i) => {
                const r = (el as HTMLElement).getBoundingClientRect();
                const gap = Math.abs(r.left + r.width / 2 - mid);
                if (gap < bestGap) { bestGap = gap; best = i; }
            });
            setSel(best);
        };
        const onScroll = () => { window.clearTimeout(timer); timer = window.setTimeout(settle, 120); };
        box.addEventListener('scroll', onScroll, { passive: true });
        return () => { window.clearTimeout(timer); box.removeEventListener('scroll', onScroll); };
    }, []);
    const total = sp.subjects.reduce((a, t) => a + countBy(t), 0);
    const ids = Q.filter((q) => sp.subjects.indexOf(q.t) !== -1).map((q) => q.i);
    return <Shell>
        <main className="fn-main"><Head wide eyebrow="Specialties" title="Study by specialty" sub={premium ? 'Subjects grouped the way a nursing course groups them.' : 'Every specialty opens with premium.'} /><div className="fn-main-inner">
            {!premium ? <div className="fn-lockbar">
                <span className="fn-lock-chip">Premium</span>
                <p>Specialties, their questions and their exams open with an invitation code.</p>
                <Link className="fn-btn fn-btn-sm" to="/plan">Unlock</Link>
            </div> : null}
            <div className="fn-rail-wrap">
                <button type="button" className="fn-rail-nav" aria-label="Previous specialty" onClick={() => go(at - 1)}>&#8249;</button>
                <div className="fn-rail" ref={rail} role="list">
                    {SPECS.map((x, i) => <article key={x.id} role="listitem" className={`fn-spec-card${i === at ? ' is-sel' : ''}${premium ? '' : ' is-locked'}`} onClick={() => go(i)}>
                        <div className="fn-spec-shot" style={{ background: '#0d1b2a' }}>
                            {SPEC_IMG[x.id] ? <img src={SPEC_IMG[x.id]} alt="" width={900} height={600} loading="lazy" decoding="async" /> : null}
                        </div>
                        <div className="fn-spec-body">
                            <span className="fn-spec-kind">{x.kind || 'Specialty'}</span>
                            <h3 className="fn-spec-title">{x.name}</h3>
                            <p className="fn-spec-ar" dir="rtl" lang="ar" translate="no">{x.ar}</p>
                        </div>
                    </article>)}
                </div>
                <button type="button" className="fn-rail-nav" aria-label="Next specialty" onClick={() => go(at + 1)}>&#8250;</button>
            </div>
            <div className="fn-spec-pick">
                <h2 className="fn-spec-pick-name">{sp.name}</h2>
                <p className="fn-spec-pick-ar" dir="rtl" lang="ar" translate="no">{sp.ar}</p>
                <Link className="fn-spec-pill" to="/bank" onClick={() => { preset.ids = ids; preset.label = sp.name; }}>{sp.name}</Link>
            </div>
            <div className={`fn-subject fn-spec fn-spec-detail${premium ? '' : ' is-locked'}`}>
                <p className="fn-spec-desc">{sp.desc}</p>
                <p className="fn-subject-meta">{sp.subjects.length} subject{sp.subjects.length === 1 ? '' : 's'} &middot; {total} question{total === 1 ? '' : 's'}</p>
                {premium ? <React.Fragment>
                    <ul className="fn-chips fn-spec-subs">
                        {sp.subjects.map((t) => <li key={t}><Link to="/bank" onClick={() => { preset.subject = t; }}>{t} ({countBy(t)})</Link></li>)}
                    </ul>
                    <div className="fn-subject-actions">
                        {total > 0 ? <Link className="fn-btn fn-btn-sm" to="/bank" onClick={() => { preset.ids = ids; preset.label = sp.name; }}>Practise all {total}</Link> : <span className="fn-tools-count">Questions are on the way.</span>}
                    </div>
                </React.Fragment> : <p className="fn-lock-note"><span aria-hidden="true">&#128274;</span> Premium</p>}
            </div>
        </div></main>
    </Shell>;
}

/* ── videos and notes ───────────────────────────────────── */
function VideoItem({ v, locked }: { v: db.Video; locked: boolean }) {
    const [src, setSrc] = React.useState('');
    React.useEffect(() => {
        if (v.kind !== 'file' || locked) return undefined;
        let url = ''; db.getFile(v.id).then((b) => { if (b) { url = URL.createObjectURL(b); setSrc(url); } });
        return () => { if (url) URL.revokeObjectURL(url); };
    }, [v.id, locked]);
    return <li className="fn-card fn-video">
        <div className="fn-card-meta"><span className="fn-chip">{v.premium ? 'Premium' : 'Free'}</span><span className="fn-card-count">{fmtDate(v.t)}</span></div>
        <h3 className="fn-video-t">{v.title}</h3>
        {v.desc ? <p className="fn-video-d">{v.desc}</p> : null}
        {locked ? <p className="fn-hint">This video is for premium students. Premium is granted by the founder with an invitation code. <Link to="/account">Enter a code</Link></p>
            : v.kind === 'link' ? <a className="fn-btn fn-btn-sm" href={v.url} target="_blank" rel="noreferrer">Watch</a>
                : src ? <video className="fn-video-el" src={src} controls playsInline preload="metadata" /> : <p className="fn-hint">Loading the video, or it is stored on another browser.</p>}
    </li>;
}

function BuiltInVideoItem({ v, locked, now }: { v: db.ChannelVideo; locked: boolean; now: number }) {
    const live = now >= v.liveAt;
    const when = new Date(v.liveAt).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' });
    return <li className="fn-card fn-video">
        <div className="fn-card-meta"><span className="fn-chip">{v.subject}</span><span className="fn-card-count">{live ? 'Premium' : 'Premieres'}</span></div>
        <h3 className="fn-video-t">{v.title}</h3>
        {locked ? <p className="fn-hint">Premium. <Link to="/plan">Enter an invitation code</Link> to watch.{live ? '' : ` Premieres ${when}.`}</p>
            : live ? <div className="fn-embed"><iframe src={`https://www.youtube-nocookie.com/embed/${v.yt}`} title={v.title} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen /></div>
                : <p className="fn-premiere">Premieres {when}. The player opens here when it goes live.</p>}
        {live ? <p className="fn-video-d"><a href={`https://youtu.be/${v.yt}`} target="_blank" rel="noreferrer">Open on YouTube</a></p> : null}
    </li>;
}

function VideosPage() {
    const premium = usePremium();
    const list = db.videos().slice().sort((a, b) => b.t - a.t);
    const now = Date.now();
    return <Shell>
        <main className="fn-main"><Head eyebrow="Videos" title="Videos" sub={premium ? 'Lessons and walkthroughs from the founder.' : 'Videos are premium.'} /><div className="fn-main-inner fn-narrow">
            {!premium ? <p className="fn-lock-line">The videos open with an invitation code. <Link to="/plan">Unlock</Link></p> : null}
            <ul className="fn-list fn-nolist">
                {db.BUILT_IN_VIDEOS.map((v) => <BuiltInVideoItem key={v.id} v={v} locked={!premium} now={now} />)}
                {list.map((v) => <VideoItem key={v.id} v={v} locked={v.premium && !premium} />)}
            </ul>
        </div></main>
    </Shell>;
}

function NewsStrip() {
    const { user } = useAuth(); const open = !!user && (user.premium || user.role === ADMIN_ROLE);
    const list = db.notes().filter((n) => !n.premium || open).sort((a, b) => b.t - a.t).slice(0, 3);
    if (!list.length) return null;
    return <section className="fn-section"><div className="fn-section-inner">
        <p className="fn-label">From Ziad</p>
        <div className="fn-news">{list.map((n) => <article key={n.id} className="fn-card"><div className="fn-card-meta"><span className="fn-chip">{n.premium ? 'Premium note' : 'Announcement'}</span><span className="fn-card-count">{fmtDate(n.t)}</span></div><h3 className="fn-video-t">{n.title}</h3><p className="fn-video-d">{n.body}</p></article>)}</div>
    </div></section>;
}

/* ── the premium lock ────────────────────────────────────
   Every subject, question, flashcard and exam sits behind this for a free account. */
function PremiumLock() {
    return <Shell>
        <main className="fn-main"><div className="fn-main-inner fn-narrow">
            <span className="fn-lock-chip">Premium</span>
            <h1 className="fn-lock-title">This part is premium.</h1>
            <p className="fn-lock-line">Every specialty, all {Q.length} questions, the exams and the videos open with an invitation code.</p>
            <Link className="fn-btn fn-land-cta" to="/plan">Unlock with a code</Link>
            <Link className="fn-lock-back" to="/">Back home</Link>
        </div></main>
    </Shell>;
}

/* Premium screens are a different area, not a locked version of the free one.
   A free student who lands on a premium address is sent to the free home instead of
   being shown a lock. */
/* /progress means the free area's progress for a free student and the premium
   progress page for a premium one. */
function AreaProgress() {
    const premium = usePremium();
    return premium ? <ProgressPage /> : <FreeProgressPage />;
}

function AreaProfile() {
    const premium = usePremium();
    return premium ? <ProfilePage /> : <Navigate to="/progress" replace />;
}

/* A premium section, for an account without premium: the page is not shown, and the
   screen says so plainly and points at the plans. The data behind it is refused by the
   database as well, so this is the signpost, not the lock. */
function NeedPremium({ children }: { children: React.ReactNode }) {
    const premium = usePremium();
    const { user } = useAuth();
    if (premium) return <React.Fragment>{children}</React.Fragment>;
    return <Shell>
        <main className="fn-main"><Head eyebrow="Premium" title="This part opens with premium" sub="This account is on the free plan." /><div className="fn-main-inner fn-narrow">
            <div className="fn-empty">
                <p>The specialties bank, exams, flashcards, videos, mistakes and saved questions open with premium. The free area stays free, the leaderboard included.</p>
                <div className="fn-actions">
                    <Link className="fn-btn" to="/pricing">See the plans</Link>
                    {user ? null : <Link className="fn-btn fn-btn-line" to="/login">Sign in</Link>}
                </div>
            </div>
        </div></main>
    </Shell>;
}

/* The admin screens are a separate download that only the admin build ever asks for.
   In the public build this is null, so no admin code and no admin route ship to students. */
const AdminSite = __ADMIN__ ? React.lazy(() => import('./admin')) : null;

/* The public site opens on the front door: until someone has an account, that is all they see.
   The founder build is never gated. */
/* The return leg of a forgotten password: the reset link opens the site, Supabase signs the
   student in for that one purpose, and this screen asks for the new password. A link that is
   expired or already used lands here too, with the reason instead of a blank page. */
function SetPasswordPage() {
    const auth = useAuth();
    const [pw, setPw] = React.useState(''); const [pw2, setPw2] = React.useState('');
    const [msg, setMsg] = React.useState(''); const [busy, setBusy] = React.useState(false);
    const back = () => { window.history.replaceState(null, '', window.location.pathname); window.location.reload(); };
    const submit = async (e: React.FormEvent) => {
        e.preventDefault(); setMsg('');
        if (pw.length < 8) { setMsg('Use at least 8 characters.'); return; }
        if (pw !== pw2) { setMsg('The two passwords do not match.'); return; }
        setBusy(true);
        const r = await auth.setNewPassword(pw);
        setBusy(false);
        if (r) { setMsg(r); return; }
        window.location.hash = '#/';
    };
    const bad = auth.linkProblem;
    return <React.Fragment>
        <header className="fn-bar"><div className="fn-bar-inner">
            <span className="fn-brand"><span className="fn-brand-name">Future Nurse</span><span className="fn-brand-sub">Nursing exam prep</span></span>
        </div></header>
        <main className="fn-main"><Head eyebrow="Your account" title={bad ? 'This link did not work' : 'Set a new password'} sub={bad ? undefined : 'Choose a new password, at least 8 characters.'} /><div className="fn-main-inner fn-narrow">
            {bad ? <div className="fn-empty"><p>{bad}</p><button type="button" className="fn-btn" onClick={back}>Back to sign in</button></div>
                : <form className="fn-form" onSubmit={submit}>
                    <label className="fn-field"><span>New password</span><input className="fn-input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
                    <label className="fn-field"><span>Repeat it</span><input className="fn-input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></label>
                    {msg ? <p className="fn-error" role="alert">{msg}</p> : null}
                    <button type="submit" className="fn-btn" disabled={busy}>{busy ? 'Saving...' : 'Save the new password'}</button>
                </form>}
        </div></main>
    </React.Fragment>;
}

/* A temporary password the founder typed is a way in, not a password to keep: the moment
   that account opens the site it is asked for one of its own, and cannot use the rest of the
   site until it has one. The mark comes off in the database when the new password is saved. */
function FirstSignInPassword() {
    const auth = useAuth();
    const [pw, setPw] = React.useState(''); const [pw2, setPw2] = React.useState('');
    const [msg, setMsg] = React.useState(''); const [busy, setBusy] = React.useState(false);
    const submit = async (e: React.FormEvent) => {
        e.preventDefault(); setMsg('');
        if (pw.length < 8) { setMsg('Use at least 8 characters.'); return; }
        if (pw !== pw2) { setMsg('The two passwords do not match.'); return; }
        setBusy(true);
        const r = await auth.setNewPassword(pw);
        setBusy(false);
        if (r) { setMsg(r); return; }
        window.location.hash = '#/';
        window.location.reload();
    };
    return <React.Fragment>
        <header className="fn-bar"><div className="fn-bar-inner">
            <span className="fn-brand"><span className="fn-brand-name">Future Nurse</span><span className="fn-brand-sub">Nursing exam prep</span></span>
        </div></header>
        <main className="fn-main"><Head eyebrow="Your account" title="Choose your own password" sub="The founder gave you a temporary one to get in. Set your own now, and use it from next time." /><div className="fn-main-inner fn-narrow">
            <form className="fn-form" onSubmit={submit}>
                <label className="fn-field"><span>New password (8 or more characters)</span><input className="fn-input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
                <label className="fn-field"><span>Repeat it</span><input className="fn-input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></label>
                {msg ? <p className="fn-error" role="alert">{msg}</p> : null}
                <button type="submit" className="fn-btn" disabled={busy}>{busy ? 'Saving...' : 'Save my password'}</button>
            </form>
        </div></main>
    </React.Fragment>;
}

/* A one-time set-password link, for when mail cannot be sent. The founder makes it, sends it
   himself, and the person opens it and chooses their own password. It works once, then it is
   dead; nothing here ever sees the password except the database function that hashes it. */
function LinkPasswordPage() {
    const [pw, setPw] = React.useState(''); const [pw2, setPw2] = React.useState('');
    const [msg, setMsg] = React.useState(''); const [busy, setBusy] = React.useState(false);
    const [done, setDone] = React.useState(false);
    const token = React.useMemo(() => {
        const m = /[?&]t=([^&]+)/.exec(window.location.hash || '');
        return m ? decodeURIComponent(m[1]) : '';
    }, []);
    const auth = useAuth();
    const email = React.useMemo(() => {
        const m = /[?&]e=([^&]+)/.exec(window.location.hash || '');
        if (m) return decodeURIComponent(m[1]);
        const w = readWait();
        return w ? w.email : '';
    }, []);
    const submit = async (e: React.FormEvent) => {
        e.preventDefault(); setMsg('');
        if (pw.length < 8) { setMsg('Use at least 8 characters.'); return; }
        if (pw !== pw2) { setMsg('The two passwords do not match.'); return; }
        setBusy(true);
        const r = await db.redeemPasswordLink(token, pw);
        if (r === 'short') { setBusy(false); setMsg('Use at least 8 characters.'); return; }
        if (r === 'bad') { setBusy(false); setMsg('This link has already been used or has expired. Ask the founder for a new one.'); return; }
        if (email) {
            const problem = await auth.login(email, pw);
            setBusy(false);
            if (!problem) { window.location.hash = '#/'; window.location.reload(); return; }
        }
        setBusy(false);
        setDone(true);
    };
    return <React.Fragment>
        <header className="fn-bar"><div className="fn-bar-inner">
            <span className="fn-brand"><span className="fn-brand-name">Future Nurse</span><span className="fn-brand-sub">Nursing exam prep</span></span>
        </div></header>
        <main className="fn-main"><Head eyebrow="Your account" title={done ? 'Your password is set' : 'Choose your password'} sub={done ? undefined : 'This link works once. Pick a password you will remember, at least 8 characters.'} /><div className="fn-main-inner fn-narrow">
            {done ? <div className="fn-empty">
                <p>Your password is saved. Sign in with it from now on.</p>
                <Link className="fn-btn" to="/login">Go to sign in</Link>
            </div> : <form className="fn-form" onSubmit={submit}>
                <label className="fn-field"><span>New password (8 or more characters)</span><input className="fn-input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
                <label className="fn-field"><span>Repeat it</span><input className="fn-input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></label>
                {msg ? <p className="fn-error" role="alert">{msg}</p> : null}
                <button type="submit" className="fn-btn" disabled={busy || !token}>{busy ? 'Saving...' : 'Save my password'}</button>
                {!token ? <p className="fn-error" role="alert">This link is missing its code. Ask the founder for a new one.</p> : null}
            </form>}
        </div></main>
    </React.Fragment>;
}

/* Shown while the saved session is being picked back up, which happens on every reload
   and after every deploy. Nothing is drawn as "signed out" before that answer is in. */
function Booting({ what }: { what: string }) {
    return <main className="fn-main"><div className="fn-main-inner fn-narrow"><p className="fn-sub">{what}</p></div></main>;
}

function Gate({ children }: { children: React.ReactNode }) {
    const { user, recovery, linkProblem, ready } = useAuth();
    const loc = useLocation();
    if (recovery || linkProblem) return <SetPasswordPage />;
    if (!ready) return <Booting what="Opening your account..." />;
    /* a temporary password has to be replaced before the site opens */
    if (user && user.mustChangePw) return <FirstSignInPassword />;
    /* a visitor can open the files page and the contact page without an account */
    const open = loc.pathname.indexOf('/files') === 0 || loc.pathname.indexOf('/contact') === 0 || loc.pathname.indexOf('/attempt') === 0 || loc.pathname.indexOf('/set-password') === 0;
    if (!__ADMIN__ && !user && !open) return <Landing />;
    return <React.Fragment>{children}</React.Fragment>;
}

function Entry() {
    const { user } = useAuth();
    /* Anyone signed in lands on the home that matches their plan; a visitor is sent to
       the founder sign-in. A signed-in student who is not the founder simply gets the free home. */
    return user ? <Home /> : <Navigate to="/admin" replace />;
}

/* ── the premium dashboard: the premium sections, and this student's own activity ── */
function PremiumDashboardPage() {
    const { user } = useAuth();
    const { p } = React.useContext(ProgressCtx);
    const answered = p.s.split('').filter((c) => c !== '0').length;
    const right = p.s.split('').filter((c) => c === '1').length;
    const wrong = p.s.split('').filter((c) => c === '2').length;
    const certs = user ? db.certs().filter((c) => c.uid === user.id).length : 0;
    const videos = db.videos().length;
    const tiles: [string, string, string, string][] = [
        ['/bank', 'The specialties bank', `${Q.length} questions, every answer explained`, `${answered} answered`],
        ['/exam', 'Exams and certificates', 'Timed or untimed, with a certificate to print', `${p.e.length} taken`],
        ['/flashcards', 'Flashcards', 'Every question as a card, marked known or not yet', ''],
        ['/videos', 'Videos', 'Every lesson, the premium ones included', `${videos} on the site`],
        ['/mistakes', 'Mistakes', 'The questions you got wrong, until you get them right', `${wrong} to fix`],

        ['/leaderboard', 'Leaderboard', 'Where this account sits against every student', ''],
        ['/saved', 'Saved questions', 'The questions you kept with the Save button', ''],
        ['/files', 'Library', 'The PDF that goes with each video', ''],
    ];
    return <Shell>
        <main className="fn-main fn-plan-page"><div className="fn-plan-inner">
            <p className="fn-plan-eyebrow">Premium</p>
            <h1 className="fn-plan-title">Your premium dashboard</h1>
            <p className="fn-plan-lede">{answered} answered · {right} right · {p.e.length} exam{p.e.length === 1 ? '' : 's'} · {certs} certificate{certs === 1 ? '' : 's'}</p>
            <ul className="fn-plan-tiles">
                {tiles.map(([to, name, desc, stat]) => <li key={to}>
                    <Link className="fn-plan-tile" to={to}>
                        <span className="fn-plan-tile-name">{name}</span>
                        <span className="fn-plan-tile-desc">{desc}</span>
                        {stat ? <span className="fn-plan-tile-stat">{stat}</span> : null}
                    </Link>
                </li>)}
            </ul>
            <div className="fn-plan-actions">
                <Link className="fn-plan-btn fn-plan-btn-line" to="/subscription">My subscription</Link>
                <Link className="fn-plan-btn fn-plan-btn-line" to="/payments">Payment history</Link>
            </div>
        </div></main>
    </Shell>;
}

export function App() {
    /* the bank arrives after the first paint on the preview route; this re-renders the
       tree once it lands so a navigation away from the preview has its questions */
    const [, setBankTick] = React.useState(0);
    React.useEffect(() => {
        const bump = () => setBankTick((n) => n + 1);
        window.addEventListener('fn:bank', bump);
        window.addEventListener('fn:fundamentals', bump);
        return () => { window.removeEventListener('fn:bank', bump); window.removeEventListener('fn:fundamentals', bump); };
    }, []);
    return <FileCard dir="ltr" lang="en">
        <SessionProvider><AuthProvider><ProgressProvider>
            <SavedSync />
            <VisitTracker />
            <Gate>
            <Routes>
                <Route path="/" element={__ADMIN__ ? <Entry /> : <Home />} />
                <Route path="/subjects" element={<NeedPremium><Subjects /></NeedPremium>} />
                <Route path="/bank" element={<NeedPremium><BankPage /></NeedPremium>} />
                <Route path="/exam" element={<NeedPremium><ExamPage /></NeedPremium>} />
                <Route path="/progress" element={<AreaProgress />} />
                <Route path="/flashcards" element={<NeedPremium><FlashPage /></NeedPremium>} />
                <Route path="/dictionary" element={<DictionaryPage />} />
                <Route path="/daily" element={<DailyPage />} />
                <Route path="/saved" element={<NeedPremium><SavedPage /></NeedPremium>} />
                <Route path="/profile" element={<AreaProfile />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/set-password" element={<LinkPasswordPage />} />
                <Route path="/account" element={<AccountPage />} />
                <Route path="/certificate/:id" element={<NeedPremium><CertificatePage /></NeedPremium>} />
                <Route path="/preview" element={<PreviewPage />} />
                <Route path="/fundamentals" element={<FundPage />} />
                <Route path="/fundamentals/quiz/:topic" element={<FundQuizRoute />} />
                <Route path="/fundamentals/:topic" element={<FundTopicPage />} />
                <Route path="/specialties" element={<NeedPremium><SpecialtiesPage /></NeedPremium>} />
                <Route path="/videos" element={<NeedPremium><VideosPage /></NeedPremium>} />
                <Route path="/plan" element={<PlanPage />} />
                <Route path="/pricing" element={<PlanPage />} />
                <Route path="/upgrade" element={<UpgradePage />} />
                <Route path="/subscription" element={<SubscriptionPage />} />
                <Route path="/payments" element={<PaymentHistoryPage />} />
                <Route path="/premium" element={<NeedPremium><PremiumDashboardPage /></NeedPremium>} />
                <Route path="/files" element={<FilesPage />} />
                <Route path="/files/:id" element={<FileViewPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/attempt" element={<AttemptPage />} />
                <Route path="/leaderboard" element={<LeaderboardPage />} />
                <Route path="/handout/:subject" element={<NeedPremium><HandoutPage /></NeedPremium>} />
                <Route path="/handout" element={<NeedPremium><HandoutPage /></NeedPremium>} />
                <Route path="/mistakes" element={<NeedPremium><MistakesPage /></NeedPremium>} />
                <Route path="/start" element={<StartPage />} />
                {AdminSite ? <Route path="/admin" element={<React.Suspense fallback={null}><AdminSite /></React.Suspense>} /> : null}
                <Route path="*" element={<Home />} />
            </Routes>
            </Gate>
        </ProgressProvider></AuthProvider></SessionProvider>
    </FileCard>;
}
