import React from 'react';
import { FileCard, Link, NavLink, Route, Routes, useNavigate, useParams, useLocation } from './files';

import founderPhoto from './photos/founder.png';
import detailPhoto from './photos/detail-bw.jpg';
import { Q, TOPICS, topicAr, countBy, SPECS, BASE } from './data';
import type { BankQ } from './data';
import * as db from './db';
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
const QBYID: Record<string, number> = {};
Q.forEach((q, i) => { QBYID[q.i] = i; });
const DICT = (dictionary as Entry[]).map((d) => ({ ...d, q: d.q.filter((id) => QBYID[id] !== undefined) })).map((d) => ({ ...d, c: d.q.length })).filter((d) => d.c > 0).sort((a, b) => a.e.toLowerCase().localeCompare(b.e.toLowerCase()));

type Session = {
    ans: Record<string, boolean>; marks: Record<string, 'k' | 'u'>; bm: string[]; daily: Record<string, number>;
    rec: (rows: { id: string; ok: boolean }[]) => void; mark: (id: string, v: 'k' | 'u') => void; clearMarks: () => void;
    toggle: (id: string) => void; setDaily: (day: string, k: number) => void;
};
const SessionCtx = React.createContext<Session>({ ans: {}, marks: {}, bm: [], daily: {}, rec: () => undefined, mark: () => undefined, clearMarks: () => undefined, toggle: () => undefined, setDaily: () => undefined });

function SessionProvider({ children }: { children: React.ReactNode }) {
    const [ans, setAns] = React.useState<Record<string, boolean>>({});
    const [marks, setMarks] = React.useState<Record<string, 'k' | 'u'>>({});
    const [bm, setBm] = React.useState<string[]>([]);
    const [daily, setDailyState] = React.useState<Record<string, number>>({});
    const value: Session = {
        ans, marks, bm, daily,
        rec: (rows) => setAns((a) => { const n = { ...a }; rows.forEach((r) => { n[r.id] = r.ok; }); return n; }),
        mark: (id, v) => setMarks((m) => ({ ...m, [id]: v })),
        clearMarks: () => setMarks({}),
        toggle: (id) => setBm((b) => (b.indexOf(id) === -1 ? [...b, id] : b.filter((x) => x !== id))),
        setDaily: (day, k) => setDailyState((d) => (d[day] !== undefined ? d : { ...d, [day]: k })),
    };
    return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

/* The daily question: derived from the date alone, so everyone gets the same one with no server.
   331 shares no factor with 560, so no question repeats within a cycle of 560 days. Day changes at midnight, Cairo time. */
function todayKey() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date()); } catch (_e) { return new Date().toISOString().slice(0, 10); }
}
function dailyIndex(key: string) {
    const [y, m, d] = key.split('-').map(Number);
    const days = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
    return (((days * 331 + 17) % Q.length) + Q.length) % Q.length;
}

/* ── accounts (development store: this browser only) ───── */
type Auth = {
    user: db.User | null; ready: boolean;
    register: (first: string, family: string, email: string, pw: string) => Promise<string | null>;
    login: (email: string, pw: string) => Promise<string | null>;
    adminLogin: (email: string, pw: string) => Promise<string | null>;
    adminSetup: (first: string, email: string, pw: string) => Promise<string | null>;
    logout: () => void; redeem: (code: string) => 'ok' | 'invalid' | 'used'; refresh: () => void;
};
const AuthCtx = React.createContext<Auth>({ user: null, ready: true, register: async () => null, login: async () => null, adminLogin: async () => null, adminSetup: async () => null, logout: () => undefined, redeem: () => 'invalid', refresh: () => undefined });
const useAuth = () => React.useContext(AuthCtx);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function AuthProvider({ children }: { children: React.ReactNode }) {
    const [tick, setTick] = React.useState(0);
    const sid = db.session();
    const user = sid ? db.users().find((u) => u.id === sid) || null : null;
    const refresh = () => setTick(tick + 1);
    const value: Auth = {
        user, ready: true, refresh,
        register: async (first, family, email, pw) => {
            if (!first.trim() || !family.trim()) return 'Enter your first name and your family name.';
            if (!EMAIL_RE.test(email.trim())) return 'Enter a valid email address.';
            if (pw.length < 8) return 'The password needs at least 8 characters.';
            if (db.users().some((u) => u.email === email.trim().toLowerCase())) return 'That email already has an account. Sign in instead.';
            const u = await db.createUser(first.trim(), family.trim(), email, pw, 'student');
            const guest = db.progress('guest');
            if (Object.keys(guest.m).length || guest.e.length) db.saveProgress(u.id, guest);
            db.setSession(u.id); refresh(); return null;
        },
        login: async (email, pw) => {
            const u = await db.checkLogin(email, pw, 'student');
            if (!u) return 'Wrong email or password.';
            db.setSession(u.id); refresh(); return null;
        },
        adminLogin: async (email, pw) => {
            const u = await db.checkLogin(email, pw, 'admin');
            if (!u) return 'Wrong email or password.';
            db.setSession(u.id); refresh(); return null;
        },
        adminSetup: async (first, email, pw) => {
            if (db.hasAdmin()) return 'An admin login already exists.';
            if (!EMAIL_RE.test(email.trim())) return 'Enter a valid email address.';
            if (pw.length < 10) return 'Use at least 10 characters for the admin password.';
            const u = await db.createUser(first.trim() || 'Ziad', 'Elmongy', email, pw, 'admin');
            db.setSession(u.id); refresh(); return null;
        },
        logout: () => { db.setSession(null); refresh(); },
        redeem: (code) => { if (!user) return 'invalid'; const r = db.redeemCode(user.id, code); refresh(); return r; },
    };
    return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

/* ── progress (per student when signed in, otherwise on this device) ── */
type ExamRec = db.ExamRec;
type Progress = { s: string; e: ExamRec[] };
const toS = (m: Record<string, string>) => Q.map((q) => m[q.i] || '0').join('');
const EMPTY: Progress = { s: '0'.repeat(Q.length), e: [] };

type Ctx = { p: Progress; save: (r: { idx: number; ok: boolean }[], rec?: ExamRec) => void; reset: () => void; message: string; ready: boolean; mirrored: boolean };
const ProgressCtx = React.createContext<Ctx>({ p: EMPTY, save: () => undefined, reset: () => undefined, message: '', ready: true, mirrored: false });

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
        rows.forEach((r) => { m[Q[r.idx].i] = r.ok ? '1' : '2'; });
        sess.rec(rows.map((r) => ({ id: Q[r.idx].i, ok: r.ok })));
        write({ m, e: rec ? [...prog.e, rec].slice(-15) : prog.e });
    };
    const reset = () => write({ m: {}, e: [] });
    const p: Progress = React.useMemo(() => ({ s: toS(prog.m), e: prog.e }), [prog]);
    const note = user ? 'Progress is saved to your account in this development build.' : '';
    return <ProgressCtx.Provider value={{ p, save, reset, message: note, ready: true, mirrored }}>{children}</ProgressCtx.Provider>;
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

function Shell({ children }: { children: React.ReactNode }) {
    const [open, setOpen] = React.useState(false);
    const { user } = useAuth();
    const nav: [string, string][] = [['/', 'Home'], ['/bank', 'Questions'], ['/flashcards', 'Flashcards'], ['/dictionary', 'Dictionary'], ['/daily', 'Daily question'], ['/exam', 'Exam'], ['/specialties', 'Specialties'], ['/videos', 'Videos'], ['/saved', 'Saved'], ['/profile', 'Profile'], user ? ['/account', 'My account'] : ['/login', 'Sign in']];
    nav.push(['/admin', 'Admin sign in']);
    return <React.Fragment>
        <header className="fn-bar">
            <div className="fn-bar-inner">
                <Link className="fn-brand" to="/"><span className="fn-brand-name">Future Nurse</span><span className="fn-brand-sub">Nursing exam prep</span></Link>
                <button type="button" className="fn-menu-btn" aria-expanded={open} aria-controls="fn-menu" onClick={() => setOpen(!open)}>
                    <span className={`fn-burger${open ? ' is-open' : ''}`} aria-hidden="true"><i /><i /></span>{open ? 'Close' : 'Menu'}
                </button>
                <nav id="fn-menu" className={`fn-nav${open ? ' is-open' : ''}`} aria-label="Main">
                    {nav.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'} className="fn-nav-link" onClick={() => setOpen(false)}>{label}</NavLink>)}
                </nav>
            </div>
        </header>
        {children}
        <footer className="fn-foot">
            <div className="fn-foot-inner">
                <div>
                    <p className="fn-foot-brand">Future Nurse</p>
                    <p className="fn-foot-line">Free nursing exam prep: questions, flashcards and a medical dictionary, in English with Arabic explanations.</p>
                </div>
                <div className="fn-foot-soon">
                    <p className="fn-foot-label">Coming next</p>
                    <p className="fn-foot-line">Leaderboard · AI assistant</p>
                    <p className="fn-foot-line fn-foot-admin"><Link to="/admin">Admin sign in</Link></p>
                </div>
            </div>
        </footer>
    </React.Fragment>;
}

function Head({ eyebrow, title, sub, wide }: { eyebrow: string; title: string; sub?: string; wide?: boolean }) {
    return <div className="fn-pagehead">
        <div className={`fn-pagehead-inner${wide ? '' : ' fn-narrow'}`}>
            <p className="fn-label">{eyebrow}</p>
            <h1 className="fn-h1">{title}</h1>
            {sub ? <p className="fn-sub">{sub}</p> : null}
        </div>
    </div>;
}

function Bar({ pct, tone }: { pct: number; tone?: string }) {
    return <div className={`fn-meter ${tone || ''}`} role="img" aria-label={`${pct}%`}><span style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>;
}

/* ── question card (bank + exam review) ─────────────────── */
function QCard({ q, num, picked, onPick }: { q: BankQ; num?: number; picked?: number; onPick?: (k: number) => void }) {
    const [ar, setAr] = React.useState(false);
    const sess = React.useContext(SessionCtx);
    const saved = sess.bm.indexOf(q.i) !== -1;
    const revealed = picked !== undefined;
    const wrongs = q.o.map((text, idx) => ({ text, idx })).filter((o) => o.idx !== q.k);
    const gotIt = revealed && picked === q.k;
    return <article className="fn-card">
        <div className="fn-card-meta">
            <span className="fn-chip">{q.t} · {LEVEL_NAME[q.l]}</span>
            <span className="fn-card-tools">
                {num ? <span className="fn-card-count">#{num}</span> : null}
                <button type="button" className={`fn-save${saved ? ' is-on' : ''}`} aria-pressed={saved} onClick={() => sess.toggle(q.i)}><Mark on={saved} />{saved ? 'Saved' : 'Save'}</button>
            </span>
        </div>
        <p className="fn-question">{q.s}</p>
        <ul className="fn-options">
            {q.o.map((text, idx) => {
                if (!revealed) {
                    return <li key={idx}>
                        <button type="button" className="fn-option fn-option-btn" onClick={() => onPick && onPick(idx)}>
                            <span className="fn-option-key">{KEYS[idx]}</span><span className="fn-option-text">{text}</span>
                        </button>
                    </li>;
                }
                const mine = picked === idx;
                return <li key={idx} className={`fn-option is-${idx === q.k ? 'right' : 'wrong'}${mine ? ' is-mine' : ''}`}>
                    <span className="fn-option-key">{KEYS[idx]}</span>
                    <span className="fn-option-text">{text}{mine ? <em className="fn-mine-tag"> Your answer</em> : null}</span>
                    {idx === q.k && <span className="fn-option-mark"><Check /></span>}
                </li>;
            })}
        </ul>
        {revealed ? <React.Fragment>
            <p className="fn-verdict">{picked === -1 ? 'Not answered.' : gotIt ? 'Correct.' : `Not quite. The answer is ${KEYS[q.k]}.`}</p>
            <div className="fn-answer">
                <p className="fn-answer-label">Why this is right</p>
                <p className="fn-answer-text">{q.n[q.k] || q.r}</p>
            </div>
            <div className="fn-wrongs">
                <p className="fn-wrongs-label">Why the others are wrong</p>
                <ul>
                    {wrongs.map((o) => <li key={o.idx}>
                        <span className="fn-wrong-text">{KEYS[o.idx]}. {o.text}{picked === o.idx ? ' (your answer)' : ''}</span>
                        <span className="fn-wrong-why">{q.n[o.idx]}</span>
                    </li>)}
                </ul>
            </div>
            {q.as ? <button type="button" className="fn-ar-btn" aria-expanded={ar} onClick={() => setAr(!ar)}>{ar ? 'Hide Arabic' : 'عربي · Arabic explanation'}</button> : null}
            {ar && q.as ? <div className="fn-ar" dir="rtl" lang="ar">
                <p className="fn-ar-q">{q.as}</p>
                <p className="fn-ar-line"><strong>الإجابة الصحيحة ({KEYS_AR[q.k]}):</strong> {q.ao[q.k]}</p>
                <p className="fn-ar-line">{q.an[q.k] || q.ar}</p>
                <ul className="fn-ar-list">
                    {q.ao.map((text, idx) => idx === q.k ? null : <li key={idx}><strong>{KEYS_AR[idx]}. {text}</strong><span>{q.an[idx]}</span></li>)}
                </ul>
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
    ['/daily', 'Daily question', 'One question a day, the same for every student. Answer it, then see the reason.'],
    ['/exam', 'Practice exam', 'Mixed or by subject, timed or not, with a score and a review at the end.'],
    ['/profile', 'Your profile', 'What you did this visit, your weakest subject and the questions you saved.'],
];

function Home() {
    const { p } = React.useContext(ProgressCtx);
    const attempted = p.s.split('').filter((c) => c !== '0').length;
    return <Shell>
        <section className="fn-hero">
            <div className="fn-hero-inner">
                <div className="fn-hero-copy">
                    <p className="fn-eyebrow">Free nursing exam prep</p>
                    <h1 className="fn-title">Master Nursing.<br />Pass Every Exam.</h1>
                    <p className="fn-lead">{Q.length} exam-style questions across {TOPICS.length} subjects. Every option is explained, with an Arabic explanation under each question.</p>
                    <div className="fn-actions">
                        <Link className="fn-btn" to="/bank">Start Learning</Link>
                        <Link className="fn-btn fn-btn-ghost" to="/daily">Today's question</Link>
                    </div>
                    {attempted > 0 ? <p className="fn-resume">You have answered {attempted} of {Q.length} questions. <Link to="/profile">See your profile</Link></p> : null}
                </div>
                <div className="fn-founder-fig">
                    <img src={founderPhoto} alt="Ziad Elmongey, founder of Future Nurse" />
                </div>
            </div>
        </section>

        <NewsStrip />

        <section className="fn-section">
            <div className="fn-section-inner">
                <p className="fn-label">What it is</p>
                <h2 className="fn-h2">A free place to study nursing, one question at a time.</h2>
                <p className="fn-sub">Future Nurse is for nursing students who want to practise, understand and check themselves. It is free to use today.</p>
                <ul className="fn-facts">
                    <li><strong>{Q.length}</strong><span>questions, each with the reason for the right answer and for every wrong one</span></li>
                    <li><strong>{TOPICS.length}</strong><span>subjects, from fundamentals to critical care</span></li>
                    <li><strong>{DICT.length}</strong><span>dictionary terms with an Arabic meaning</span></li>
                    <li><strong>English + عربي</strong><span>English first, with an Arabic explanation under each question</span></li>
                </ul>
            </div>
        </section>

        <section className="fn-section">
            <div className="fn-section-inner">
                <p className="fn-label">What you can do</p>
                <h2 className="fn-h2">Everything in one place.</h2>
                <div className="fn-tiles">
                    {TILES.map(([to, t, b]) => <Link key={to} to={to} className="fn-tile"><span className="fn-tile-t">{t}</span><span className="fn-tile-b">{b}</span><span className="fn-tile-go">Open</span></Link>)}
                </div>
            </div>
        </section>

        <section className="fn-section">
            <div className="fn-section-inner">
                <p className="fn-label">How it works</p>
                <h2 className="fn-h2">Three steps.</h2>
                <div className="fn-steps">
                    {STEPS.map(([n, t, b]) => <div key={n} className="fn-step"><span className="fn-step-n">{n}</span><h3 className="fn-step-t">{t}</h3><p className="fn-step-b">{b}</p></div>)}
                </div>
            </div>
        </section>

        <section className="fn-section">
            <div className="fn-section-inner">
                <p className="fn-label">Subjects</p>
                <h2 className="fn-h2">Everything an exam can ask.</h2>
                <ul className="fn-chips">
                    {TOPICS.map((t) => <li key={t.n}><Link to="/bank" onClick={() => { preset.subject = t.n; }}>{t.n}</Link></li>)}
                </ul>
                <div className="fn-actions"><Link className="fn-btn fn-btn-line" to="/subjects">See subjects with question counts</Link></div>
            </div>
        </section>

        <section className="fn-section fn-founder">
            <div className="fn-section-inner fn-founder-grid">
                <figure className="fn-photo">
                    <img src={detailPhoto} alt="Ziad in scrubs in an operating theatre" />
                </figure>
                <div>
                    <p className="fn-label">Why this exists</p>
                    <h2 className="fn-h2">Built by a nursing student, for nursing students.</h2>
                    <p className="fn-body">Future Nurse began as a page where Ziad Elmongey posted one nursing question a day. Students kept asking for more, and for the reasons behind the answers.</p>
                    <p className="fn-body">This is that idea grown up: a place to study a subject, practise it, sit a mock exam, and come back to see what improved.</p>
                    <p className="fn-body fn-sign">Ziad Elmongey<span>Founder, Future Nurse</span></p>
                </div>
            </div>
        </section>

        <section className="fn-cta">
            <div className="fn-cta-inner">
                <h2 className="fn-cta-t">Start with one question.</h2>
                <p className="fn-cta-b">No sign-up. Pick a subject, answer, and read why.</p>
                <div className="fn-actions">
                    <Link className="fn-btn" to="/bank">Start Learning</Link>
                    <Link className="fn-btn fn-btn-ghost" to="/flashcards">Try flashcards</Link>
                </div>
            </div>
        </section>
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
                        <p className="fn-subject-ar" dir="rtl" lang="ar">{t.a}</p>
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
    const [topic, setTopic] = React.useState(preset.subject);
    const [level, setLevel] = React.useState('all');
    const [text, setText] = React.useState('');
    const [only, setOnly] = React.useState<{ ids: string[]; label: string } | null>(preset.ids ? { ids: preset.ids, label: preset.label } : null);
    const [page, setPage] = React.useState(1);
    const [picks, setPicks] = React.useState<Record<string, number>>({});
    const { save } = React.useContext(ProgressCtx);
    const topRef = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => { preset.subject = 'all'; preset.ids = null; preset.label = ''; }, []);
    const answeredN = Object.keys(picks).length;
    const rightN = Q.filter((q) => picks[q.i] === q.k).length;
    const onPick = (q: BankQ, k: number) => {
        if (picks[q.i] !== undefined) return;
        setPicks({ ...picks, [q.i]: k });
        save([{ idx: Q.indexOf(q), ok: k === q.k }]);
    };

    const found = React.useMemo(() => {
        const term = text.trim().toLowerCase();
        return Q.map((q, idx) => ({ q, num: idx + 1 })).filter(({ q }) => {
            if (only && only.ids.indexOf(q.i) === -1) return false;
            if (topic !== 'all' && q.t !== topic) return false;
            if (level !== 'all' && q.l !== level) return false;
            if (!term) return true;
            return [q.s, q.o.join(' '), q.t, q.as, q.ao.join(' ')].join(' ').toLowerCase().indexOf(term) !== -1;
        });
    }, [topic, level, text, only]);

    const pages = Math.max(1, Math.ceil(found.length / PAGE));
    const cur = Math.min(page, pages);
    const shown = found.slice((cur - 1) * PAGE, cur * PAGE);
    const go = (n: number) => { setPage(n); if (topRef.current) topRef.current.scrollIntoView({ block: 'start' }); };
    const upd = (fn: () => void) => { fn(); setPage(1); };

    return <Shell>
        <main className="fn-main"><Head eyebrow="Question bank" title="Test yourself" sub="Pick an answer. Then you see the right one in blue, why it is right, and why every other option is wrong." /><div className="fn-main-inner fn-narrow">
            {answeredN > 0 ? <div className="fn-score-bar" role="status">
                <span><strong>Score {rightN} / {answeredN}</strong> · {Math.round((rightN / answeredN) * 100)}% right this visit</span>
                <button type="button" className="fn-ar-btn fn-score-reset" onClick={() => setPicks({})}>Reset score</button>
            </div> : null}
            {only ? <div className="fn-next fn-only"><p>Showing the questions that use <strong>{only.label}</strong>.</p><button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => upd(() => setOnly(null))}>Show all questions</button></div> : null}
            <div className="fn-tools" ref={topRef}>
                <input className="fn-input" type="search" placeholder="Search questions, e.g. digoxin" value={text} onChange={(e) => upd(() => setText(e.target.value))} aria-label="Search" />
                <div className="fn-tools-row">
                    <select className="fn-select" value={topic} onChange={(e) => upd(() => setTopic(e.target.value))} aria-label="Subject">
                        <option value="all">All subjects ({Q.length})</option>
                        {TOPICS.map((t) => <option key={t.n} value={t.n}>{t.n} ({countBy(t.n)})</option>)}
                    </select>
                    <select className="fn-select fn-select-sm" value={level} onChange={(e) => upd(() => setLevel(e.target.value))} aria-label="Difficulty">
                        <option value="all">All levels</option>
                        {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_NAME[l]}</option>)}
                    </select>
                </div>
                <p className="fn-tools-count">{found.length === 0 ? 'No questions match.' : `${(cur - 1) * PAGE + 1}-${Math.min(cur * PAGE, found.length)} of ${found.length}`}</p>
            </div>
            <div className="fn-list">{shown.map(({ q, num }) => <QCard key={q.i} q={q} num={num} picked={picks[q.i]} onPick={(k) => onPick(q, k)} />)}</div>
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

type Run = { idxs: number[]; answers: number[]; timed: boolean; limit: number; label: string };

function shuffle<T>(a: T[]): T[] {
    const r = a.slice();
    for (let i = r.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
    return r;
}

function ExamPage() {
    const { save } = React.useContext(ProgressCtx);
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
    React.useEffect(() => { preset.subject = 'all'; }, []);

    const pool = Q.map((q, i) => i).filter((i) => (subject === 'all' || Q[i].t === subject) && (level === 'all' || Q[i].l === level));
    const n = Math.min(count, pool.length);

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

    const start = () => {
        const idxs = shuffle(pool).slice(0, n);
        const label = `${subject === 'all' ? 'Mixed' : subject}${level === 'all' ? '' : ` · ${LEVEL_NAME[level]}`}`;
        const r: Run = { idxs, answers: idxs.map(() => -1), timed, limit: idxs.length * SEC_PER_Q, label };
        startedAt.current = Date.now();
        setLeft(r.limit); setCur(0); setDone(null); setWrongOnly(false); setRun(r);
        window.scrollTo(0, 0);
    };
    const pick = (k: number) => { if (!run) return; const a = run.answers.slice(); a[cur] = k; setRun({ ...run, answers: a }); };

    /* running */
    if (run) {
        const q = Q[run.idxs[cur]];
        const answered = run.answers.filter((a) => a >= 0).length;
        return <Shell>
            <main className="fn-main"><div className="fn-main-inner fn-narrow">
                <div className="fn-exam-top">
                    <span className="fn-exam-q">Question {cur + 1} of {run.idxs.length}</span>
                    {run.timed ? <span className={`fn-timer${left <= 60 ? ' is-low' : ''}`} role="timer">{fmt(Math.max(0, left))}</span> : <span className="fn-timer">Untimed</span>}
                </div>
                <Bar pct={(answered / run.idxs.length) * 100} />
                <article className="fn-card fn-exam-card">
                    <div className="fn-card-meta"><span className="fn-chip">{q.t}</span></div>
                    <p className="fn-question">{q.s}</p>
                    <ul className="fn-options">
                        {q.o.map((text, idx) => <li key={idx}>
                            <button type="button" className={`fn-option fn-option-btn${run.answers[cur] === idx ? ' is-picked' : ''}`} onClick={() => pick(idx)}>
                                <span className="fn-option-key">{KEYS[idx]}</span><span className="fn-option-text">{text}</span>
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
                <CertButton mode={r.label} c={correct} n={total} />
                <h2 className="fn-h3">Review</h2>
                <label className="fn-check"><input type="checkbox" checked={wrongOnly} onChange={(e) => setWrongOnly(e.target.checked)} /> Show only the ones I got wrong or skipped</label>
                <div className="fn-list">
                    {list.length === 0 ? <p className="fn-sub">Nothing to review. Every answer was right.</p> : list.map(({ idx, k }) => <QCard key={idx} q={Q[idx]} num={k + 1} picked={r.answers[k]} />)}
                </div>
            </div></main>
        </Shell>;
    }

    /* setup */
    return <Shell>
        <main className="fn-main"><Head eyebrow="Exam mode" title="Sit a practice exam" sub="Answers stay hidden until you finish. Then you get a score, your strong and weak subjects, and every explanation." /><div className="fn-main-inner fn-narrow">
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
                <div className="fn-field"><span>Questions</span>
                    <div className="fn-seg" role="group" aria-label="Number of questions">
                        {[10, 20, 30, 50].map((c) => <button key={c} type="button" className={count === c ? 'is-on' : ''} onClick={() => setCount(c)}>{c}</button>)}
                    </div></div>
                <div className="fn-field"><span>Timer</span>
                    <div className="fn-seg" role="group" aria-label="Timer">
                        <button type="button" className={timed ? 'is-on' : ''} onClick={() => setTimed(true)}>Timed</button>
                        <button type="button" className={timed ? '' : 'is-on'} onClick={() => setTimed(false)}>Untimed</button>
                    </div></div>
                <p className="fn-tools-count">{pool.length === 0 ? 'No questions match these choices.' : `${n} questions${n < count ? ` (only ${pool.length} match)` : ''}${timed ? ` · ${fmt(n * SEC_PER_Q)} on the clock` : ''}`}</p>
                <button type="button" className="fn-btn" disabled={pool.length === 0} onClick={start}>Start exam</button>
            </div>
        </div></main>
    </Shell>;
}

/* ── progress ───────────────────────────────────────────── */
function ProgressPage() {
    const { p, reset, message, mirrored } = React.useContext(ProgressCtx);
    const [sure, setSure] = React.useState(false);
    const stats = subjectStats(p).filter((s) => s.seen > 0).map((s) => ({ ...s, pct: Math.round((s.right / s.seen) * 100) })).sort((a, b) => a.pct - b.pct);
    const seen = stats.reduce((a, s) => a + s.seen, 0);
    const right = stats.reduce((a, s) => a + s.right, 0);
    const acc = seen ? Math.round((right / seen) * 100) : 0;
    const weakest = stats.filter((s) => s.seen >= 2)[0];
    return <Shell>
        <main className="fn-main"><Head eyebrow="Progress" title="Your progress" sub="Built from the exams you have taken. Each question counts its latest result." /><div className="fn-main-inner fn-narrow">
            {p.e.length === 0 ? <div className="fn-empty">
                <p>No exams yet. Take one and your strengths and gaps show up here.</p>
                <Link className="fn-btn" to="/exam">Sit an exam</Link>
            </div> : <React.Fragment>
                <div className="fn-stats">
                    <div className="fn-stat"><span className="fn-stat-n">{p.e.length}</span><span className="fn-stat-l">exams taken</span></div>
                    <div className="fn-stat"><span className="fn-stat-n">{seen}<small> / {Q.length}</small></span><span className="fn-stat-l">questions answered</span></div>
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
            <p className="fn-note">{mirrored ? 'Progress is saved in this browser. It stays on this device only.' : (message || 'Progress is not saved between visits yet.')}</p>
        </div></main>
    </Shell>;
}

/* ── flashcards ─────────────────────────────────────────── */
function FlashPage() {
    const sess = React.useContext(SessionCtx);
    const [subject, setSubject] = React.useState(preset.subject);
    const [mode, setMode] = React.useState<'all' | 'todo' | 'saved'>('all');
    const [i, setI] = React.useState(0);
    const [flip, setFlip] = React.useState(false);
    const rank = React.useMemo(() => shuffle(Q.map((_q, k) => k)), []);
    React.useEffect(() => { preset.subject = 'all'; }, []);
    const deck = rank.filter((k) => {
        const q = Q[k];
        if (subject !== 'all' && q.t !== subject) return false;
        if (mode === 'todo') return sess.marks[q.i] !== 'k';
        if (mode === 'saved') return sess.bm.indexOf(q.i) !== -1;
        return true;
    });
    const total = subject === 'all' ? Q.length : countBy(subject);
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
                        {q.as ? <div className="fn-flash-ar" dir="rtl" lang="ar"><p>{q.ao[q.k]}</p><p>{q.ar}</p></div> : null}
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
                    <div className="fn-dict-top"><h3 className="fn-dict-term">{d.e}</h3><span className="fn-dict-ar" dir="rtl" lang="ar">{d.a}</span></div>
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

/* ── daily question ─────────────────────────────────────── */
function DailyPage() {
    const sess = React.useContext(SessionCtx);
    const { save } = React.useContext(ProgressCtx);
    const day = todayKey();
    const idx = dailyIndex(day);
    const q = Q[idx];
    const picked = sess.daily[day];
    const nice = new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    const pick = (k: number) => { if (picked !== undefined) return; sess.setDaily(day, k); save([{ idx, ok: k === q.k }]); };
    return <Shell>
        <main className="fn-main"><Head eyebrow="Daily question" title="Today's question" sub={`${nice}. Everyone gets the same one, and it changes at midnight, Cairo time.`} /><div className="fn-main-inner fn-narrow">
            <QCard q={q} picked={picked} onPick={pick} />
            {picked !== undefined ? <div className="fn-actions">
                <Link className="fn-btn" to="/bank" onClick={() => { preset.subject = q.t; }}>More {q.t}</Link>
                <Link className="fn-btn fn-btn-line" to="/flashcards">Flashcards</Link>
            </div> : null}
            <p className="fn-note">There is no streak or history yet. Keeping those between visits needs sign-in, which is not built.</p>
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
        <main className="fn-main"><Head eyebrow="Saved" title="Saved questions" sub="Questions you saved with the Save button. They stay for this visit. Close or reload the page and the list is empty again." /><div className="fn-main-inner fn-narrow">
            {list.length === 0 ? <div className="fn-empty">
                <p>Nothing saved yet. Tap Save on any question, card or the daily question to keep it here.</p>
                <Link className="fn-btn" to="/bank">Go to questions</Link>
            </div> : <div className="fn-list">
                {list.map((n) => <QCard key={Q[n].i} q={Q[n]} picked={picks[Q[n].i]} onPick={(k) => { if (picks[Q[n].i] !== undefined) return; setPicks({ ...picks, [Q[n].i]: k }); save([{ idx: n, ok: k === Q[n].k }]); }} />)}
            </div>}
        </div></main>
    </Shell>;
}

/* ── profile (this visit) ───────────────────────────────── */
function ProfilePage() {
    const sess = React.useContext(SessionCtx);
    const ids = Object.keys(sess.ans);
    const right = ids.filter((id) => sess.ans[id]).length;
    const by: Record<string, [number, number]> = {};
    ids.forEach((id) => { const t = Q[QBYID[id]].t; by[t] = by[t] || [0, 0]; by[t][1] += 1; if (sess.ans[id]) by[t][0] += 1; });
    const rows = Object.keys(by).map((t) => ({ t, c: by[t][0], n: by[t][1], pct: Math.round((by[t][0] / by[t][1]) * 100) })).sort((a, b) => a.pct - b.pct || b.n - a.n);
    const weakest = rows.filter((r) => r.n >= 2)[0];
    const marks = Object.keys(sess.marks);
    const known = marks.filter((id) => sess.marks[id] === 'k').length;
    const day = todayKey();
    const dailyDone = sess.daily[day] !== undefined;
    const dailyRight = dailyDone && sess.daily[day] === Q[dailyIndex(day)].k;
    return <Shell>
        <main className="fn-main"><Head eyebrow="Profile" title="Your visit" sub="What you have done since you opened the site. It is kept in this page only, so it is gone when you close or reload it." /><div className="fn-main-inner fn-narrow">
            <div className="fn-stats">
                <div className="fn-stat"><span className="fn-stat-n">{ids.length}</span><span className="fn-stat-l">questions answered</span></div>
                <div className="fn-stat"><span className="fn-stat-n">{ids.length ? `${Math.round((right / ids.length) * 100)}%` : '-'}</span><span className="fn-stat-l">score ({right} right)</span></div>
                <div className="fn-stat"><span className="fn-stat-n">{sess.bm.length}</span><span className="fn-stat-l">saved questions</span></div>
            </div>
            <div className="fn-stats">
                <div className="fn-stat"><span className="fn-stat-n">{known}<small> / {marks.length}</small></span><span className="fn-stat-l">flashcards known</span></div>
                <div className="fn-stat"><span className="fn-stat-n">{dailyDone ? (dailyRight ? 'Right' : 'Missed') : 'Open'}</span><span className="fn-stat-l">today's question</span></div>
                <div className="fn-stat"><span className="fn-stat-n">{DICT.length}</span><span className="fn-stat-l">terms to look up</span></div>
            </div>
            {weakest ? <div className="fn-next"><p><strong>Weakest subject this visit: {weakest.t}</strong> ({weakest.c} of {weakest.n} right).</p>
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
            <p className="fn-note">There are no accounts yet, so this profile does not follow you to another visit or device.</p>
        </div></main>
    </Shell>;
}

/* ── visits ─────────────────────────────────────────────── */
function VisitTracker() {
    const loc = useLocation();
    const { user } = useAuth();
    React.useEffect(() => {
        if (loc.pathname.indexOf('/admin') === 0) return;
        db.logVisit({ t: Date.now(), v: db.visitorId(), u: user ? user.id : undefined, p: loc.pathname });
    }, [loc.pathname, user ? user.id : '']);
    return null;
}

const PAGE_NAME: Record<string, string> = { '/': 'Home', '/bank': 'Questions', '/flashcards': 'Flashcards', '/dictionary': 'Dictionary', '/daily': 'Daily question', '/exam': 'Exam', '/saved': 'Saved', '/profile': 'Profile', '/subjects': 'Subjects', '/progress': 'Progress', '/specialties': 'Specialties', '/videos': 'Videos', '/account': 'My account', '/register': 'Register', '/login': 'Sign in' };
const fmtDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDay = (t: number) => new Date(t).toISOString().slice(0, 10);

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
        if (r) setErr(r); else nav('/account');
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
    const submit = async (e: React.FormEvent) => { e.preventDefault(); setErr(''); setBusy(true); const r = await auth.login(f.email, f.pw); setBusy(false); if (r) setErr(r); else nav('/account'); };
    return <Shell>
        <main className="fn-main"><Head eyebrow="Sign in" title="Welcome back" sub="Your progress, certificates and saved questions are on your account." /><div className="fn-main-inner fn-narrow">
            <form className="fn-form" onSubmit={submit}>
                <label className="fn-field"><span>Email</span><input className="fn-input" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
                <label className="fn-field"><span>Password</span><input className="fn-input" type="password" autoComplete="current-password" value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} required /></label>
                {err ? <p className="fn-error" role="alert">{err}</p> : null}
                <button type="submit" className="fn-btn" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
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
                <div className="fn-stat"><span className="fn-stat-n">{mine.length}</span><span className="fn-stat-l">certificates</span></div>
                <div className="fn-stat"><span className="fn-stat-n">{fmtDate(user.createdAt)}</span><span className="fn-stat-l">joined</span></div>
            </div>
            {!user.premium ? <div className="fn-card fn-redeem">
                <h2 className="fn-h3 fn-tight">Have a premium invitation code?</h2>
                <p className="fn-sub">Premium is granted by the founder. Enter the code you were given.</p>
                <div className="fn-redeem-row">
                    <label className="fn-field"><span>Invitation code</span><input className="fn-input" value={code} placeholder="FN-XXXX-XXXX" onChange={(e) => setCode(e.target.value)} /></label>
                    <button type="button" className="fn-btn" onClick={() => { const r = auth.redeem(code); setMsg(r === 'ok' ? 'Premium is on for your account.' : r === 'used' ? 'That code was already used.' : 'That code is not valid.'); }}>Redeem</button>
                </div>
                {msg ? <p className="fn-tools-count" role="status">{msg}</p> : null}
            </div> : <div className="fn-next"><p><strong>Premium is on.</strong> Premium-only videos and notes are open to you.</p></div>}
            <h2 className="fn-h3">Certificates</h2>
            {mine.length === 0 ? <p className="fn-sub">None yet. Finish a practice exam and a certificate is offered on the results page.</p> : <ul className="fn-recent">
                {mine.map((c) => <li key={c.id}><span>{fmtDate(c.t)} · {c.mode}</span><span><Link to={`/certificate/${c.id}`}>{c.c}/{c.n} · open</Link></span></li>)}
            </ul>}
            <div className="fn-actions">
                <Link className="fn-btn fn-btn-line fn-btn-sm" to="/progress">Exam history</Link>
                <button type="button" className="fn-btn fn-btn-line fn-btn-sm" onClick={() => { auth.logout(); nav('/'); }}>Sign out</button>
            </div>
            <p className="fn-note">Development build: accounts are kept in this browser only. They become real, on every device, when the online database is connected.</p>
        </div></main>
    </Shell>;
}

/* ── certificate ────────────────────────────────────────── */
function CertButton({ mode, c, n }: { mode: string; c: number; n: number }) {
    const { user } = useAuth(); const nav = useNavigate(); const [made, setMade] = React.useState('');
    if (!user) return <div className="fn-next"><p>Create a free account to get a certificate for this exam.</p><Link className="fn-btn fn-btn-sm" to="/register">Create account</Link></div>;
    if (c === 0) return <div className="fn-next"><p>A certificate is offered once you have answered at least one question in the exam.</p></div>;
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
    if (!cert || !user || (user.id !== cert.uid && user.role !== 'admin')) return <Shell><main className="fn-main"><Head eyebrow="Certificate" title="Not found" /><div className="fn-main-inner fn-narrow"><div className="fn-empty"><p>This certificate is not available. Sign in to the account it was issued to.</p><Link className="fn-btn" to="/login">Sign in</Link></div></div></main></Shell>;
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
function SpecialtiesPage() {
    return <Shell>
        <main className="fn-main"><Head wide eyebrow="Specialties" title="Study by specialty" sub="Subjects grouped the way a nursing course groups them. Pick a specialty to see what it covers." /><div className="fn-main-inner">
            <div className="fn-grid">
                {SPECS.map((sp) => {
                    const total = sp.subjects.reduce((a, t) => a + countBy(t), 0);
                    const ids = Q.filter((q) => sp.subjects.indexOf(q.t) !== -1).map((q) => q.i);
                    return <div key={sp.id} className="fn-subject fn-spec">
                        <h3 className="fn-subject-name">{sp.name}</h3>
                        <p className="fn-subject-ar" dir="rtl" lang="ar">{sp.ar}</p>
                        <p className="fn-spec-desc">{sp.desc}</p>
                        <p className="fn-subject-meta">{sp.subjects.length} subject{sp.subjects.length === 1 ? '' : 's'} · {total} question{total === 1 ? '' : 's'}</p>
                        <ul className="fn-chips fn-spec-subs">
                            {sp.subjects.map((t) => <li key={t}><Link to="/bank" onClick={() => { preset.subject = t; }}>{t} ({countBy(t)})</Link></li>)}
                        </ul>
                        <div className="fn-subject-actions">
                            {total > 0 ? <Link className="fn-btn fn-btn-sm" to="/bank" onClick={() => { preset.ids = ids; preset.label = sp.name; }}>Practise all {total}</Link> : <span className="fn-tools-count">Questions are on the way.</span>}
                        </div>
                    </div>;
                })}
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

function VideosPage() {
    const { user } = useAuth();
    const list = db.videos().slice().sort((a, b) => b.t - a.t);
    const open = !!user && (user.premium || user.role === 'admin');
    return <Shell>
        <main className="fn-main"><Head eyebrow="Videos" title="Watch and learn" sub="Lessons and walkthroughs from the founder." /><div className="fn-main-inner fn-narrow">
            {list.length === 0 ? <div className="fn-empty"><p>No videos yet. They show up here as soon as they are posted.</p></div> : <ul className="fn-list fn-nolist">{list.map((v) => <VideoItem key={v.id} v={v} locked={v.premium && !open} />)}</ul>}
        </div></main>
    </Shell>;
}

function NewsStrip() {
    const { user } = useAuth(); const open = !!user && (user.premium || user.role === 'admin');
    const list = db.notes().filter((n) => !n.premium || open).sort((a, b) => b.t - a.t).slice(0, 3);
    if (!list.length) return null;
    return <section className="fn-section"><div className="fn-section-inner">
        <p className="fn-label">From Ziad</p>
        <div className="fn-news">{list.map((n) => <article key={n.id} className="fn-card"><div className="fn-card-meta"><span className="fn-chip">{n.premium ? 'Premium note' : 'Announcement'}</span><span className="fn-card-count">{fmtDate(n.t)}</span></div><h3 className="fn-video-t">{n.title}</h3><p className="fn-video-d">{n.body}</p></article>)}</div>
    </div></section>;
}

/* ── admin ──────────────────────────────────────────────── */
function AdminGate() {
    const auth = useAuth(); const { user } = auth;
    if (user && user.role === 'admin') return <AdminPage />;
    return <AdminLogin />;
}

function AdminLogin() {
    const auth = useAuth(); const setup = !db.hasAdmin();
    const [f, setF] = React.useState({ first: 'Ziad', email: '', pw: '', pw2: '' }); const [err, setErr] = React.useState(''); const [busy, setBusy] = React.useState(false);
    const submit = async (e: React.FormEvent) => {
        e.preventDefault(); setErr('');
        if (setup && f.pw !== f.pw2) { setErr('The two passwords do not match.'); return; }
        setBusy(true); const r = setup ? await auth.adminSetup(f.first, f.email, f.pw) : await auth.adminLogin(f.email, f.pw); setBusy(false); if (r) setErr(r);
    };
    return <Shell>
        <main className="fn-main"><Head eyebrow="Admin" title={setup ? 'Set up the admin login' : 'Admin sign in'} sub={setup ? 'First time here. Choose the email and password only you will use.' : 'This area is for the founder only.'} /><div className="fn-main-inner fn-narrow">
            <form className="fn-form" onSubmit={submit}>
                {setup ? <label className="fn-field"><span>Your first name</span><input className="fn-input" value={f.first} onChange={(e) => setF({ ...f, first: e.target.value })} /></label> : null}
                <label className="fn-field"><span>Email</span><input className="fn-input" type="email" autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
                <label className="fn-field"><span>Password{setup ? ' (10 or more characters)' : ''}</span><input className="fn-input" type="password" autoComplete={setup ? 'new-password' : 'current-password'} value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} required /></label>
                {setup ? <label className="fn-field"><span>Repeat the password</span><input className="fn-input" type="password" autoComplete="new-password" value={f.pw2} onChange={(e) => setF({ ...f, pw2: e.target.value })} required /></label> : null}
                {err ? <p className="fn-error" role="alert">{err}</p> : null}
                <button type="submit" className="fn-btn" disabled={busy}>{setup ? 'Create admin login' : 'Sign in'}</button>
                <p className="fn-tools-count">Development build: the admin login is stored in this browser. In the online version the admin area is protected by the server, not by this page.</p>
            </form>
        </div></main>
    </Shell>;
}

type Tab = 'overview' | 'students' | 'questions' | 'specialties' | 'notes' | 'videos';
const TABS: [Tab, string][] = [['overview', 'Overview'], ['students', 'Students'], ['questions', 'Questions'], ['specialties', 'Specialties'], ['notes', 'Announcements'], ['videos', 'Videos']];

const TAB_KEY = 'fn.adminTab';
function AdminPage() {
    const auth = useAuth();
    const [tab, setTabState] = React.useState<Tab>(() => (window.sessionStorage.getItem(TAB_KEY) as Tab) || 'overview');
    const setTab = (t: Tab) => { try { window.sessionStorage.setItem(TAB_KEY, t); } catch (_e) { /* ignore */ } setTabState(t); };
    const [, bump] = React.useState(0); const again = () => bump((n) => n + 1);
    return <Shell>
        <main className="fn-main"><Head wide eyebrow="Admin" title="Control room" sub={`Signed in as ${auth.user!.email}.`} /><div className="fn-main-inner">
            <div className="fn-devbanner" role="note"><strong>Development build.</strong> Everything here is stored in this browser only, so it shows this browser's visitors and students, not the whole world. The online database makes it real for every device.</div>
            <div className="fn-tabs" role="tablist">{TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
            {tab === 'overview' ? <AdminOverview onChange={again} /> : null}
            {tab === 'students' ? <AdminStudents onChange={again} /> : null}
            {tab === 'questions' ? <AdminQuestions /> : null}
            {tab === 'specialties' ? <AdminSpecialties /> : null}
            {tab === 'notes' ? <AdminNotes onChange={again} /> : null}
            {tab === 'videos' ? <AdminVideos onChange={again} /> : null}
            <div className="fn-actions"><button type="button" className="fn-btn fn-btn-line fn-btn-sm" onClick={() => auth.logout()}>Sign out of admin</button></div>
        </div></main>
    </Shell>;
}

function studentStats(uid: string) {
    const p = db.progress(uid); const by: Record<string, [number, number]> = {};
    Object.keys(p.m).forEach((id) => { const qi = QBYID[id]; if (qi === undefined) return; const t = Q[qi].t; by[t] = by[t] || [0, 0]; by[t][1] += 1; if (p.m[id] === '1') by[t][0] += 1; });
    const rows = Object.keys(by).map((t) => ({ t, c: by[t][0], n: by[t][1], pct: Math.round((by[t][0] / by[t][1]) * 100) })).sort((a, b) => a.pct - b.pct || b.n - a.n);
    const answered = rows.reduce((a, r) => a + r.n, 0); const right = rows.reduce((a, r) => a + r.c, 0);
    return { p, rows, answered, acc: answered ? Math.round((right / answered) * 100) : 0, weakest: rows.filter((r) => r.n >= 2)[0] };
}

function AdminOverview({ onChange }: { onChange: () => void }) {
    const us = db.users().filter((u) => u.role === 'student'); const vs = db.visits();
    const now = Date.now(); const day = 86400000;
    const days = Array.from({ length: 14 }, (_x, i) => fmtDay(now - (13 - i) * day));
    const per: Record<string, { n: number; u: Set<string> }> = {}; days.forEach((d) => { per[d] = { n: 0, u: new Set<string>() }; });
    vs.forEach((v) => { const d = fmtDay(v.t); if (per[d]) { per[d].n += 1; per[d].u.add(v.v); } });
    const max = Math.max(1, ...days.map((d) => per[d].n));
    const uniq = new Set(vs.map((v) => v.v)).size; const signed = vs.filter((v) => v.u).length;
    const pages: Record<string, number> = {}; vs.forEach((v) => { pages[v.p] = (pages[v.p] || 0) + 1; });
    const top = Object.keys(pages).sort((a, b) => pages[b] - pages[a]).slice(0, 6);
    const ex = us.reduce((a, u) => a + db.progress(u.id).e.length, 0);
    const demo = us.some((u) => u.demo);
    const sample = <React.Fragment>
        <h2 className="fn-h3">Sample data</h2>
        <p className="fn-sub">To see these screens with something in them, add 12 clearly marked demo students with progress and visits. They are removed with one tap.</p>
        <div className="fn-actions">
            {!demo ? <button type="button" className="fn-btn fn-btn-sm" onClick={async () => { await db.addDemo(Q); onChange(); }}>Add demo students</button>
                : <button type="button" className="fn-btn fn-btn-line fn-btn-sm" onClick={() => { db.clearDemo(); onChange(); }}>Remove demo students</button>}
        </div>
    </React.Fragment>;
    return <div>
        <div className="fn-stats fn-stats4">
            <div className="fn-stat"><span className="fn-stat-n">{us.length}</span><span className="fn-stat-l">students</span></div>
            <div className="fn-stat"><span className="fn-stat-n">{us.filter((u) => u.premium).length}</span><span className="fn-stat-l">premium</span></div>
            <div className="fn-stat"><span className="fn-stat-n">{vs.length}</span><span className="fn-stat-l">page visits</span></div>
            <div className="fn-stat"><span className="fn-stat-n">{uniq}</span><span className="fn-stat-l">different visitors</span></div>
        </div>
        {us.length === 0 ? sample : null}
        <h2 className="fn-h3">Visits, last 14 days</h2>
        <div className="fn-bars" role="img" aria-label="Visits per day for the last 14 days">
            {days.map((d) => <div key={d} className="fn-bar-col" title={`${d}: ${per[d].n} visits, ${per[d].u.size} visitors`}><span className="fn-bar-fill" style={{ height: `${Math.max(2, (per[d].n / max) * 100)}%` }} /><span className="fn-bar-lbl">{d.slice(8)}</span></div>)}
        </div>
        <p className="fn-tools-count">{signed} of {vs.length} visits were by signed-in students. {ex} exams taken by students.</p>
        <h2 className="fn-h3">Most visited pages</h2>
        {top.length ? <ul className="fn-recent">{top.map((p) => <li key={p}><span>{PAGE_NAME[p] || p}</span><span>{pages[p]}</span></li>)}</ul> : <p className="fn-sub">No visits recorded yet.</p>}
        {us.length === 0 ? null : sample}
    </div>;
}

function AdminStudents({ onChange }: { onChange: () => void }) {
    const [text, setText] = React.useState(''); const [open, setOpen] = React.useState<string | null>(null);
    const us = db.users().filter((u) => u.role === 'student').sort((a, b) => b.createdAt - a.createdAt);
    const term = text.trim().toLowerCase();
    const list = us.filter((u) => !term || `${u.first} ${u.family} ${u.email}`.toLowerCase().indexOf(term) !== -1);
    const [codes, setCodes] = React.useState(db.codes());
    const lastSeen = (id: string) => { const v = db.visits().filter((x) => x.u === id).pop(); return v ? fmtDate(v.t) : 'no visits yet'; };
    return <div>
        <div className="fn-card fn-codebox">
            <h2 className="fn-h3 fn-tight">Premium invitation codes</h2>
            <p className="fn-sub">Premium cannot be self-assigned. Make a code, send it to someone, and they redeem it on their account. Or grant premium straight from a student's card below.</p>
            <button type="button" className="fn-btn fn-btn-sm" onClick={() => { const c = [{ code: db.makeCode(), createdAt: Date.now() }, ...codes]; db.saveCodes(c); setCodes(c); }}>Make a new code</button>
            {codes.length ? <ul className="fn-recent fn-codes">{codes.slice(0, 8).map((c) => <li key={c.code}><span className="fn-code">{c.code}</span><span>{c.usedBy ? `used ${fmtDate(c.usedAt || 0)}` : 'not used'}</span></li>)}</ul> : null}
        </div>
        <div className="fn-tools"><input className="fn-input" type="search" placeholder="Search students by name or email" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search students" /><p className="fn-tools-count">{list.length} student{list.length === 1 ? '' : 's'}</p></div>
        {list.length === 0 ? <div className="fn-empty"><p>No students yet. They appear here as soon as someone registers.</p></div> : null}
        <div className="fn-grid">
            {list.map((u) => {
                const st = studentStats(u.id);
                return <div key={u.id} className="fn-subject fn-invite">
                    <div className="fn-card-meta"><span className="fn-chip">{u.premium ? 'Premium' : 'Free'}</span>{u.demo ? <span className="fn-chip fn-chip-demo">Demo</span> : null}</div>
                    <h3 className="fn-subject-name">{u.first} {u.family}</h3>
                    <p className="fn-subject-ar fn-wrapword">{u.email}</p>
                    <p className="fn-subject-meta">Joined {fmtDate(u.createdAt)} · last visit {lastSeen(u.id)}</p>
                    <div className="fn-invitecard"><span className="fn-invitecard-l">Invitation card</span><span className="fn-code">{u.code}</span></div>
                    <p className="fn-subject-meta">{st.answered} answered · {st.acc}% right · {st.p.e.length} exam{st.p.e.length === 1 ? '' : 's'}{st.weakest ? ` · weakest: ${st.weakest.t}` : ''}</p>
                    <div className="fn-subject-actions">
                        {u.premium ? <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => { db.patchUser(u.id, { premium: false }); onChange(); }}>Revoke premium</button>
                            : <button type="button" className="fn-btn fn-btn-sm" onClick={() => { db.patchUser(u.id, { premium: true, premiumAt: Date.now() }); onChange(); }}>Grant premium</button>}
                        <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => setOpen(open === u.id ? null : u.id)}>{open === u.id ? 'Hide progress' : 'Progress'}</button>
                    </div>
                    {open === u.id ? <div className="fn-invite-more">
                        {st.rows.length ? <ul className="fn-sw">{st.rows.map((r) => <li key={r.t}><div className="fn-sw-top"><span className="fn-sw-name">{r.t}</span><span className="fn-sw-n">{r.c} of {r.n}</span></div><Bar pct={r.pct} /></li>)}</ul> : <p className="fn-tools-count">No answers yet.</p>}
                        {st.p.e.length ? <ul className="fn-recent">{st.p.e.slice().reverse().map((e, i) => <li key={i}><span>{e.d} · {e.mode}</span><span>{e.c}/{e.n}</span></li>)}</ul> : null}
                    </div> : null}
                </div>;
            })}
        </div>
    </div>;
}

type QForm = { id: string; t: string; newT: string; l: string; s: string; o: string[]; k: number; r: string; n: string[]; as: string; ao: string[]; ar: string };
const blankForm = (): QForm => ({ id: '', t: TOPICS[0].n, newT: '', l: 'medium', s: '', o: ['', '', '', ''], k: 0, r: '', n: ['', '', '', ''], as: '', ao: ['', '', '', ''], ar: '' });

function AdminQuestions() {
    const [text, setText] = React.useState(''); const [status, setStatus] = React.useState('all'); const [page, setPage] = React.useState(1);
    const [form, setForm] = React.useState<QForm | null>(null); const [err, setErr] = React.useState('');
    const [bulk, setBulk] = React.useState(''); const [bulkMsg, setBulkMsg] = React.useState(''); const [ok, setOk] = React.useState(false);
    const done = () => window.location.reload();
    const ed = db.edits(); const hid = db.hidden(); const cu = db.customQ();
    type Row = { q: db.RawQ; st: 'published' | 'draft' | 'hidden' | 'edited' | 'custom'; custom: boolean };
    const all: Row[] = [
        ...BASE.map((q) => { const m = ed[q.i] ? ({ ...q, ...ed[q.i] } as db.RawQ) : (q as unknown as db.RawQ); return { q: m, st: (hid.indexOf(q.i) !== -1 ? 'hidden' : ed[q.i] ? 'edited' : 'published') as Row['st'], custom: false }; }),
        ...cu.map((q) => ({ q, st: (q.status === 'draft' ? 'draft' : 'custom') as Row['st'], custom: true })),
    ];
    const drafts = cu.filter((q) => q.status === 'draft');
    const term = text.trim().toLowerCase();
    const found = all.filter((r) => (status === 'all' || (status === 'published' ? r.st === 'published' || r.st === 'edited' || r.st === 'custom' : r.st === status)) && (!term || `${r.q.s} ${r.q.t} ${r.q.i}`.toLowerCase().indexOf(term) !== -1));
    const PER = 15; const pages = Math.max(1, Math.ceil(found.length / PER)); const cur = Math.min(page, pages);
    const shown = found.slice((cur - 1) * PER, cur * PER);
    const subjects = Array.from(new Set([...TOPICS.map((t) => t.n), ...cu.map((q) => q.t)]));

    const open = (r: Row) => setForm({ id: r.q.i, t: r.q.t, newT: '', l: r.q.l, s: r.q.s, o: r.q.o.slice(), k: r.q.k, r: r.q.r, n: (r.q.n || []).concat(['', '', '', '']).slice(0, 4), as: r.q.as || '', ao: (r.q.ao || []).concat(['', '', '', '']).slice(0, 4), ar: r.q.ar || '' });
    const save = () => {
        if (!form) return; setErr('');
        const t = form.newT.trim() || form.t;
        if (!form.s.trim() || form.o.some((x) => !x.trim()) || !form.r.trim()) { setErr('Fill the question, all four options and the reason.'); return; }
        if (form.n.some((x) => !x.trim())) { setErr('Write why each option is right or wrong (four explanations).'); return; }
        if (form.newT.trim() && !db.customSubjects().concat(TOPICS).some((x) => x.n === t)) db.saveCustomSubjects([...db.customSubjects(), { n: t, a: '' }]);
        const body = { t, l: form.l, s: form.s.trim(), o: form.o.map((x) => x.trim()), k: form.k, r: form.r.trim(), n: form.n.map((x) => x.trim()), as: form.as.trim(), ao: form.ao.map((x) => x.trim()), ar: form.ar.trim(), an: [] as string[] };
        if (!form.id) db.saveCustomQ([...cu, { i: `c${Date.now().toString(36)}`, ...body, status: 'draft', custom: true }]);
        else if (cu.some((q) => q.i === form.id)) db.saveCustomQ(cu.map((q) => (q.i === form.id ? { ...q, ...body } : q)));
        else db.saveEdits({ ...ed, [form.id]: body });
        done();
    };
    const setStatus1 = (id: string, st: 'draft' | 'published') => { db.saveCustomQ(cu.map((q) => (q.i === id ? { ...q, status: st } : q))); done(); };
    const importBatch = () => {
        setBulkMsg('');
        try {
            const arr = JSON.parse(bulk) as Partial<db.RawQ>[]; if (!Array.isArray(arr)) throw new Error('Paste a list of questions in [ ] brackets.');
            const bad: string[] = [];
            const add: db.RawQ[] = [];
            arr.forEach((x, i) => {
                const okq = x && typeof x.s === 'string' && x.s.trim() && typeof x.t === 'string' && Array.isArray(x.o) && x.o.length === 4 && x.o.every((y) => typeof y === 'string' && y.trim()) && typeof x.k === 'number' && x.k >= 0 && x.k <= 3 && typeof x.r === 'string' && x.r.trim() && Array.isArray(x.n) && x.n.length === 4;
                if (!okq) { bad.push(`#${i + 1}`); return; }
                add.push({ i: `c${Date.now().toString(36)}${i}`, t: x.t as string, l: x.l || 'medium', s: x.s as string, o: x.o as string[], k: x.k as number, r: x.r as string, n: x.n as string[], as: x.as, ao: x.ao, ar: x.ar, an: x.an, status: 'draft', custom: true, batch: new Date().toISOString().slice(0, 10) });
            });
            if (bad.length) { setBulkMsg(`Nothing imported. These need fixing: ${bad.slice(0, 12).join(', ')}. Each question needs t (subject), s (question), o (4 options), k (correct 0-3), r (reason) and n (4 explanations).`); return; }
            db.saveCustomQ([...cu, ...add]); done();
        } catch (e) { setBulkMsg(`Could not read that: ${(e as Error).message}`); }
    };
    return <div>
        <div className="fn-stats fn-stats4">
            <div className="fn-stat"><span className="fn-stat-n">{Q.length}</span><span className="fn-stat-l">live for students</span></div>
            <div className="fn-stat"><span className="fn-stat-n">{drafts.length}</span><span className="fn-stat-l">drafts to review</span></div>
            <div className="fn-stat"><span className="fn-stat-n">{hid.length}</span><span className="fn-stat-l">hidden</span></div>
            <div className="fn-stat"><span className="fn-stat-n">{Object.keys(ed).length}</span><span className="fn-stat-l">edited</span></div>
        </div>
        <p className="fn-sub">New and imported questions start as drafts. Students see them only after you publish them, one at a time or after a review.</p>
        {form ? <div className="fn-card fn-qform">
            <h2 className="fn-h3 fn-tight">{form.id ? 'Edit question' : 'New question'}</h2>
            <label className="fn-field"><span>Subject</span><select className="fn-select" value={form.t} onChange={(e) => setForm({ ...form, t: e.target.value })}>{subjects.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
            <label className="fn-field"><span>Or a new subject</span><input className="fn-input" value={form.newT} placeholder="Leave empty to use the subject above" onChange={(e) => setForm({ ...form, newT: e.target.value })} /></label>
            <label className="fn-field"><span>Level</span><select className="fn-select" value={form.l} onChange={(e) => setForm({ ...form, l: e.target.value })}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
            <label className="fn-field"><span>Question</span><textarea className="fn-input fn-ta" rows={3} value={form.s} onChange={(e) => setForm({ ...form, s: e.target.value })} /></label>
            {[0, 1, 2, 3].map((i) => <div key={i} className="fn-qopt">
                <label className="fn-field"><span>Option {KEYS[i]}</span><input className="fn-input" value={form.o[i]} onChange={(e) => { const o = form.o.slice(); o[i] = e.target.value; setForm({ ...form, o }); }} /></label>
                <label className="fn-field"><span>Why {KEYS[i]} is {form.k === i ? 'right' : 'wrong'}</span><textarea className="fn-input fn-ta" rows={2} value={form.n[i]} onChange={(e) => { const n = form.n.slice(); n[i] = e.target.value; setForm({ ...form, n }); }} /></label>
            </div>)}
            <label className="fn-field"><span>Correct option</span><select className="fn-select" value={form.k} onChange={(e) => setForm({ ...form, k: Number(e.target.value) })}>{KEYS.map((k, i) => <option key={k} value={i}>{k}</option>)}</select></label>
            <label className="fn-field"><span>One-line reason (shown on flashcards)</span><textarea className="fn-input fn-ta" rows={2} value={form.r} onChange={(e) => setForm({ ...form, r: e.target.value })} /></label>
            <details className="fn-details"><summary>Arabic (optional)</summary>
                <label className="fn-field"><span>Question in Arabic</span><textarea className="fn-input fn-ta" dir="rtl" rows={2} value={form.as} onChange={(e) => setForm({ ...form, as: e.target.value })} /></label>
                {[0, 1, 2, 3].map((i) => <label key={i} className="fn-field"><span>Option {KEYS[i]} in Arabic</span><input className="fn-input" dir="rtl" value={form.ao[i]} onChange={(e) => { const ao = form.ao.slice(); ao[i] = e.target.value; setForm({ ...form, ao }); }} /></label>)}
                <label className="fn-field"><span>Reason in Arabic</span><textarea className="fn-input fn-ta" dir="rtl" rows={2} value={form.ar} onChange={(e) => setForm({ ...form, ar: e.target.value })} /></label>
            </details>
            {err ? <p className="fn-error" role="alert">{err}</p> : null}
            <div className="fn-actions"><button type="button" className="fn-btn" onClick={save}>{form.id ? 'Save changes' : 'Save as draft'}</button><button type="button" className="fn-btn fn-btn-line" onClick={() => setForm(null)}>Cancel</button></div>
        </div> : <div className="fn-actions fn-actions-top"><button type="button" className="fn-btn fn-btn-sm" onClick={() => setForm(blankForm())}>Add a question</button></div>}

        <details className="fn-details fn-card"><summary>Import a reviewed batch</summary>
            <p className="fn-sub">Paste a list of questions as JSON. They come in as drafts, nothing goes live until you publish. Fields: t, l, s, o (4 options), k (0 to 3), r, n (4 explanations), and optional as, ao, ar.</p>
            <textarea className="fn-input fn-ta" rows={6} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder='[{"t":"Pharmacology","l":"medium","s":"...","o":["a","b","c","d"],"k":1,"r":"...","n":["...","...","...","..."]}]' />
            {bulkMsg ? <p className="fn-error" role="alert">{bulkMsg}</p> : null}
            <div className="fn-actions"><button type="button" className="fn-btn fn-btn-sm" disabled={!bulk.trim()} onClick={importBatch}>Import as drafts</button></div>
        </details>

        {drafts.length ? <div className="fn-card fn-draftbox">
            <h2 className="fn-h3 fn-tight">{drafts.length} draft{drafts.length === 1 ? '' : 's'} waiting</h2>
            <label className="fn-check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> I have read these and they are correct</label>
            <button type="button" className="fn-btn fn-btn-sm" disabled={!ok} onClick={() => { db.saveCustomQ(cu.map((q) => (q.status === 'draft' ? { ...q, status: 'published' } : q))); done(); }}>Publish all {drafts.length}</button>
        </div> : null}

        <div className="fn-tools"><input className="fn-input" type="search" placeholder="Search the questions" value={text} onChange={(e) => { setText(e.target.value); setPage(1); }} aria-label="Search" />
            <div className="fn-tools-row"><select className="fn-select" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status"><option value="all">All</option><option value="published">Live</option><option value="draft">Drafts</option><option value="hidden">Hidden</option><option value="edited">Edited</option></select></div>
            <p className="fn-tools-count">{found.length} question{found.length === 1 ? '' : 's'}</p></div>
        <ul className="fn-qlist">
            {shown.map((r) => <li key={r.q.i} className="fn-qrow">
                <div className="fn-card-meta"><span className="fn-chip">{r.q.t}</span><span className="fn-chip fn-chip-st">{r.st === 'custom' ? 'live (new)' : r.st === 'published' ? 'live' : r.st}</span></div>
                <p className="fn-qrow-s">{r.q.s}</p>
                <div className="fn-subject-actions">
                    <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => open(r)}>Edit</button>
                    {r.st === 'draft' ? <button type="button" className="fn-btn fn-btn-sm" onClick={() => setStatus1(r.q.i, 'published')}>Publish</button> : null}
                    {r.custom && r.st !== 'draft' ? <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => setStatus1(r.q.i, 'draft')}>Unpublish</button> : null}
                    {r.custom ? <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => { db.saveCustomQ(cu.filter((q) => q.i !== r.q.i)); done(); }}>Delete</button>
                        : r.st === 'hidden' ? <button type="button" className="fn-btn fn-btn-sm" onClick={() => { db.saveHidden(hid.filter((x) => x !== r.q.i)); done(); }}>Restore</button>
                            : <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => { db.saveHidden([...hid, r.q.i]); done(); }}>Hide</button>}
                </div>
            </li>)}
        </ul>
        {pages > 1 ? <nav className="fn-pager"><button type="button" className="fn-btn fn-btn-line fn-btn-sm" disabled={cur <= 1} onClick={() => setPage(cur - 1)}>Previous</button><span className="fn-pager-n">{cur} / {pages}</span><button type="button" className="fn-btn fn-btn-sm" disabled={cur >= pages} onClick={() => setPage(cur + 1)}>Next</button></nav> : null}
    </div>;
}

function AdminSpecialties() {
    const [sub, setSub] = React.useState({ n: '', a: '' }); const [sp, setSp] = React.useState({ name: '', ar: '', desc: '', subjects: [] as string[] });
    const done = () => window.location.reload();
    const customS = db.customSubjects(); const customSp = db.specialties();
    return <div>
        <div className="fn-card fn-qform"><h2 className="fn-h3 fn-tight">Add a subject</h2>
            <p className="fn-sub">A subject is what a question belongs to. A new one starts with no questions.</p>
            <label className="fn-field"><span>Name in English</span><input className="fn-input" value={sub.n} onChange={(e) => setSub({ ...sub, n: e.target.value })} /></label>
            <label className="fn-field"><span>Name in Arabic (optional)</span><input className="fn-input" dir="rtl" value={sub.a} onChange={(e) => setSub({ ...sub, a: e.target.value })} /></label>
            <button type="button" className="fn-btn fn-btn-sm" disabled={!sub.n.trim()} onClick={() => { db.saveCustomSubjects([...customS, { n: sub.n.trim(), a: sub.a.trim() }]); done(); }}>Add subject</button>
            {customS.length ? <ul className="fn-recent">{customS.map((s) => <li key={s.n}><span>{s.n}</span><button type="button" className="fn-ar-btn fn-nomargin" onClick={() => { db.saveCustomSubjects(customS.filter((x) => x.n !== s.n)); done(); }}>Remove</button></li>)}</ul> : null}
        </div>
        <div className="fn-card fn-qform"><h2 className="fn-h3 fn-tight">Add a specialty</h2>
            <p className="fn-sub">A specialty groups subjects and explains what they cover.</p>
            <label className="fn-field"><span>Name in English</span><input className="fn-input" value={sp.name} onChange={(e) => setSp({ ...sp, name: e.target.value })} /></label>
            <label className="fn-field"><span>Name in Arabic (optional)</span><input className="fn-input" dir="rtl" value={sp.ar} onChange={(e) => setSp({ ...sp, ar: e.target.value })} /></label>
            <label className="fn-field"><span>What it covers</span><textarea className="fn-input fn-ta" rows={3} value={sp.desc} onChange={(e) => setSp({ ...sp, desc: e.target.value })} /></label>
            <fieldset className="fn-fieldset"><legend>Subjects in it</legend>
                {TOPICS.map((t) => <label key={t.n} className="fn-check"><input type="checkbox" checked={sp.subjects.indexOf(t.n) !== -1} onChange={(e) => setSp({ ...sp, subjects: e.target.checked ? [...sp.subjects, t.n] : sp.subjects.filter((x) => x !== t.n) })} /> {t.n}</label>)}
            </fieldset>
            <button type="button" className="fn-btn fn-btn-sm" disabled={!sp.name.trim()} onClick={() => { db.saveSpecialties([...customSp, { id: db.rid('sp'), name: sp.name.trim(), ar: sp.ar.trim(), desc: sp.desc.trim(), subjects: sp.subjects }]); done(); }}>Add specialty</button>
            {customSp.length ? <ul className="fn-recent">{customSp.map((s) => <li key={s.id}><span>{s.name}</span><button type="button" className="fn-ar-btn fn-nomargin" onClick={() => { db.saveSpecialties(customSp.filter((x) => x.id !== s.id)); done(); }}>Remove</button></li>)}</ul> : null}
        </div>
    </div>;
}

function AdminNotes({ onChange }: { onChange: () => void }) {
    const [f, setF] = React.useState({ title: '', body: '', premium: false });
    const list = db.notes().sort((a, b) => b.t - a.t);
    return <div>
        <div className="fn-card fn-qform"><h2 className="fn-h3 fn-tight">Post an announcement</h2>
            <label className="fn-field"><span>Title</span><input className="fn-input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
            <label className="fn-field"><span>Text</span><textarea className="fn-input fn-ta" rows={4} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
            <label className="fn-check"><input type="checkbox" checked={f.premium} onChange={(e) => setF({ ...f, premium: e.target.checked })} /> Premium students only</label>
            <button type="button" className="fn-btn fn-btn-sm" disabled={!f.title.trim() || !f.body.trim()} onClick={() => { db.saveNotes([{ id: db.rid('n'), title: f.title.trim(), body: f.body.trim(), premium: f.premium, t: Date.now() }, ...list]); setF({ title: '', body: '', premium: false }); onChange(); }}>Post it</button>
            <p className="fn-tools-count">The latest three show on the home page.</p>
        </div>
        <ul className="fn-qlist">{list.map((n) => <li key={n.id} className="fn-qrow"><div className="fn-card-meta"><span className="fn-chip">{n.premium ? 'Premium' : 'Everyone'}</span><span className="fn-card-count">{fmtDate(n.t)}</span></div><p className="fn-qrow-s">{n.title}</p><p className="fn-video-d">{n.body}</p><button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => { db.saveNotes(list.filter((x) => x.id !== n.id)); onChange(); }}>Delete</button></li>)}</ul>
    </div>;
}

function AdminVideos({ onChange }: { onChange: () => void }) {
    const [f, setF] = React.useState({ title: '', desc: '', kind: 'link' as 'link' | 'file', url: '', premium: false }); const [file, setFile] = React.useState<File | null>(null); const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState('');
    const list = db.videos().sort((a, b) => b.t - a.t);
    const add = async () => {
        setErr(''); const id = db.rid('v');
        if (f.kind === 'link' && !/^https?:\/\//i.test(f.url.trim())) { setErr('Paste the full link, starting with https://'); return; }
        if (f.kind === 'file' && !file) { setErr('Choose a video file.'); return; }
        setBusy(true);
        try { if (f.kind === 'file' && file) await db.putFile(id, file); } catch (_e) { setBusy(false); setErr('This browser could not store that file.'); return; }
        db.saveVideos([{ id, title: f.title.trim(), desc: f.desc.trim(), kind: f.kind, url: f.kind === 'link' ? f.url.trim() : undefined, fileName: file ? file.name : undefined, premium: f.premium, t: Date.now() }, ...list]);
        setBusy(false); setF({ title: '', desc: '', kind: 'link', url: '', premium: false }); setFile(null); onChange();
    };
    return <div>
        <div className="fn-card fn-qform"><h2 className="fn-h3 fn-tight">Add a video</h2>
            <label className="fn-field"><span>Title</span><input className="fn-input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
            <label className="fn-field"><span>Short description</span><textarea className="fn-input fn-ta" rows={2} value={f.desc} onChange={(e) => setF({ ...f, desc: e.target.value })} /></label>
            <div className="fn-field"><span>Source</span><div className="fn-seg"><button type="button" className={f.kind === 'link' ? 'is-on' : ''} onClick={() => setF({ ...f, kind: 'link' })}>Link (YouTube)</button><button type="button" className={f.kind === 'file' ? 'is-on' : ''} onClick={() => setF({ ...f, kind: 'file' })}>Upload a file</button></div></div>
            {f.kind === 'link' ? <label className="fn-field"><span>Video link</span><input className="fn-input" type="url" placeholder="https://" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></label>
                : <label className="fn-field"><span>Video file</span><input className="fn-input" type="file" accept="video/*" onChange={(e) => setFile(e.target.files && e.target.files[0] ? e.target.files[0] : null)} /></label>}
            <label className="fn-check"><input type="checkbox" checked={f.premium} onChange={(e) => setF({ ...f, premium: e.target.checked })} /> Premium students only</label>
            {f.kind === 'file' ? <p className="fn-tools-count">Development build: an uploaded file stays in this browser only. The online version stores it in cloud storage.</p> : null}
            {err ? <p className="fn-error" role="alert">{err}</p> : null}
            <button type="button" className="fn-btn fn-btn-sm" disabled={!f.title.trim() || busy} onClick={add}>{busy ? 'Saving...' : 'Add video'}</button>
        </div>
        <ul className="fn-qlist">{list.map((v) => <li key={v.id} className="fn-qrow"><div className="fn-card-meta"><span className="fn-chip">{v.premium ? 'Premium' : 'Free'}</span><span className="fn-card-count">{v.kind === 'file' ? 'file' : 'link'}</span></div><p className="fn-qrow-s">{v.title}</p><button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={async () => { if (v.kind === 'file') await db.delFile(v.id); db.saveVideos(list.filter((x) => x.id !== v.id)); onChange(); }}>Delete</button></li>)}</ul>
    </div>;
}

export function App() {
    return <FileCard dir="ltr" lang="en">
        <SessionProvider><AuthProvider><ProgressProvider>
            <VisitTracker />
            <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/subjects" element={<Subjects />} />
                <Route path="/bank" element={<BankPage />} />
                <Route path="/exam" element={<ExamPage />} />
                <Route path="/progress" element={<ProgressPage />} />
                <Route path="/flashcards" element={<FlashPage />} />
                <Route path="/dictionary" element={<DictionaryPage />} />
                <Route path="/daily" element={<DailyPage />} />
                <Route path="/saved" element={<SavedPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/account" element={<AccountPage />} />
                <Route path="/certificate/:id" element={<CertificatePage />} />
                <Route path="/specialties" element={<SpecialtiesPage />} />
                <Route path="/videos" element={<VideosPage />} />
                <Route path="/admin" element={<AdminGate />} />
                <Route path="*" element={<Home />} />
            </Routes>
        </ProgressProvider></AuthProvider></SessionProvider>
    </FileCard>;
}
