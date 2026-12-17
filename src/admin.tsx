import React from 'react';
import { Link, Navigate } from './files';
import * as db from './db';
import { Q, TOPICS, countBy, SPECS, BASE, QBYID } from './data';
import { FQ } from './fundamentals';
import { useAuth, Head, Shell, Bar, PAGE_NAME, fmtDate, fmtDay } from './common';
import { ADMIN_ROLE } from './flags';
import { NudgePanel } from './notify';
import * as remote from './remote';
import { seedFundamentalsIfEmpty } from './seed';

const KEYS = ['A', 'B', 'C', 'D'];

/* ── the daily quiz length ──────────────────────────────
   One number for the whole site: how many questions today's quiz holds. It is saved with
   the site, so every student gets the same length and the automatic notification can say
   the count out loud. */
const QUIZ_COUNT_KEY = 'daily_quiz_count';
const QUIZ_COUNT_DEFAULT = 10;
const QUIZ_COUNT_MAX = 30;
function DailyQuizSetting() {
    const [n, setN] = React.useState('');
    const [msg, setMsg] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    React.useEffect(() => {
        let live = true;
        db.setting(QUIZ_COUNT_KEY, String(QUIZ_COUNT_DEFAULT)).then((v) => { if (live) setN(v); }).catch(() => { if (live) setN(String(QUIZ_COUNT_DEFAULT)); });
        return () => { live = false; };
    }, []);
    const save = async () => {
        const raw = Math.round(Number(n));
        if (!Number.isFinite(raw) || raw < 1 || raw > QUIZ_COUNT_MAX) { setMsg(`Type a number from 1 to ${QUIZ_COUNT_MAX}.`); return; }
        setBusy(true);
        const err = await db.putSetting(QUIZ_COUNT_KEY, String(raw));
        setBusy(false);
        setN(String(raw));
        setMsg(err ? `Not saved: ${err}` : `Saved. Today's quiz and every quiz after it has ${raw} questions.`);
    };
    return <div className="fn-nudge fn-quiz-set">
        <h3 className="fn-h3 fn-tight">Daily quiz</h3>
        <p className="fn-sub">How many questions today's quiz holds. Everyone gets the same quiz, and the automatic notification says the count.</p>
        <div className="fn-redeem-row">
            <label className="fn-field"><span>Questions a day</span><input className="fn-input" type="number" inputMode="numeric" min={1} max={QUIZ_COUNT_MAX} value={n} onChange={(e) => { setN(e.target.value); setMsg(''); }} /></label>
            <button type="button" className="fn-btn" disabled={busy || !n} onClick={save}>{busy ? 'Saving' : 'Save'}</button>
        </div>
        <p className="fn-tools-count">{msg || `Between 1 and ${QUIZ_COUNT_MAX}. Ten unless changed.`}</p>
    </div>;
}

/* ── admin ──────────────────────────────────────────────── */
function AdminGate() {
    const { user, ready } = useAuth();
    /* the saved session is restored a moment after the page appears: until that answer is
       in, this is not the sign-in screen, it is just not decided yet */
    if (!ready) return <main className="fn-main"><div className="fn-main-inner fn-narrow"><p className="fn-sub">Opening the control room...</p></div></main>;
    if (user && user.role === ADMIN_ROLE) return <AdminPage />;
    /* Signed in but not the founder: the free home, not an error. */
    if (user) return <Navigate to="/" replace />;
    return <AdminLogin />;
}

function AdminLogin() {
    const auth = useAuth();
    const [f, setF] = React.useState({ email: '', pw: '' }); const [err, setErr] = React.useState(''); const [busy, setBusy] = React.useState(false);
    const submit = async (e: React.FormEvent) => {
        e.preventDefault(); setErr(''); setBusy(true);
        /* One plain sign-in against the founder's own account. The role comes from the
           database; there is no setup step and no fixed demo pair any more. */
        const r = await auth.founderLogin(f.email, f.pw); setBusy(false); if (r) setErr(r);
    };
    return <React.Fragment>
        <header className="fn-bar"><div className="fn-bar-inner">
            <span className="fn-brand"><span className="fn-brand-name">Future Nurse</span><span className="fn-brand-sub">Nursing exam prep</span></span>
        </div></header>
        <main className="fn-main"><Head eyebrow="Admin" title="Founder sign in" sub="This area is for the founder only." /><div className="fn-main-inner fn-narrow">
            <form className="fn-form" onSubmit={submit}>
                <label className="fn-field"><span>Email</span><input className="fn-input" type="email" autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
                <label className="fn-field"><span>Password</span><input className="fn-input" type="password" autoComplete="current-password" value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} required /></label>
                {err ? <p className="fn-error" role="alert">{err}</p> : null}
                <button type="submit" className="fn-btn" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
                <p className="fn-tools-count">Sign in with the founder's own account. The role is read from the database, so any other account lands on the free home.</p>
            </form>
        </div></main>
    </React.Fragment>;
}

type Tab = 'overview' | 'students' | 'questions' | 'specialties' | 'notes' | 'videos' | 'files' | 'nudges';
const TABS: [Tab, string][] = [['overview', 'Overview'], ['students', 'Students'], ['questions', 'Questions'], ['specialties', 'Specialties'], ['notes', 'Announcements'], ['videos', 'Videos'], ['files', 'Files'], ['nudges', 'Notifications']];

const TAB_KEY = 'fn.adminTab';
function AdminPage() {
    const auth = useAuth();
    const [qNew, setQNew] = React.useState(0);
    const [tab, setTabState] = React.useState<Tab>(() => (window.sessionStorage.getItem(TAB_KEY) as Tab) || 'overview');
    const setTab = (t: Tab) => { try { window.sessionStorage.setItem(TAB_KEY, t); } catch (_e) { /* ignore */ } setTabState(t); };
    const [, bump] = React.useState(0); const again = () => bump((n) => n + 1);
    return <Shell>
        <main className="fn-main"><Head wide eyebrow="Admin" title="Control room" sub={`Signed in as ${auth.user!.email}.`} /><div className="fn-main-inner">
            <div className="fn-devbanner" role="note">{db.REMOTE
                ? `Accounts, progress, codes and requests are saved in the database. The free bank still ships with the site until it is loaded. Build ${__BUILD__}.`
                : 'Development build. Everything here is stored in this browser only.'}</div>
            <div className="fn-admin-actions">
                <button type="button" className="fn-btn fn-btn-sm" onClick={() => { setTab('questions'); setQNew((n) => n + 1); }}>+ Add a question</button>
            </div>
            <div className="fn-tabs" role="tablist">{TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
            {tab === 'overview' ? <AdminOverview onChange={again} /> : null}
            {tab === 'students' ? <AdminStudents onChange={again} /> : null}
            <FounderMessenger />
            {tab === 'questions' ? <AdminQuestions startNew={qNew} /> : null}
            {tab === 'specialties' ? <AdminSpecialties /> : null}
            {tab === 'notes' ? <AdminNotes onChange={again} /> : null}
            {tab === 'videos' ? <AdminVideos onChange={again} /> : null}
            {tab === 'files' ? <AdminFiles onChange={again} /> : null}
            {tab === 'nudges' ? <React.Fragment><DailyQuizSetting /><NudgePanel /></React.Fragment> : null}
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

/* The free bank lives in two database tables. This card says whether it is there, and
   loads it from the copy that ships with the app if it is not. */
function FundamentalsCard() {
    const [n, setN] = React.useState<number | null>(null);
    const [msg, setMsg] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const refresh = React.useCallback(async () => { setN(await remote.fundamentalsCount()); }, []);
    React.useEffect(() => { if (db.REMOTE) void refresh(); }, [refresh]);
    if (!db.REMOTE) return null;
    const load = async () => {
        setBusy(true); setMsg('');
        const text = await seedFundamentalsIfEmpty();
        await refresh();
        setMsg(text); setBusy(false);
    };
    return <div className="fn-card fn-fdbank">
        <h2 className="fn-h3 fn-tight">The free fundamentals bank</h2>
        <p className="fn-sub">{n === null ? 'Checking the database...' : n === 0 ? 'Not in the database yet. The free area shows the copy that ships with the site.' : `${n} questions in the database.`}</p>
        <div className="fn-actions"><button type="button" className="fn-btn fn-btn-sm" disabled={busy} onClick={load}>{busy ? 'Working...' : n ? 'Check again' : 'Load the bank into the database'}</button></div>
        {msg ? <p className="fn-tools-count" role="status">{msg}</p> : null}
    </div>;
}

function AdminOverview({ onChange }: { onChange: () => void }) {
    const real = useAllProgress();
    /* demo students are made up to fill an empty screen; they never enter a real number */
    const us = db.users().filter((u) => u.role === 'student' && !u.demo);
    const vs = db.visits().filter((v) => String(v.v).indexOf('demo-') !== 0);
    const now = Date.now(); const day = 86400000;
    const days = Array.from({ length: 14 }, (_x, i) => fmtDay(now - (13 - i) * day));
    const per: Record<string, { n: number; u: Set<string> }> = {}; days.forEach((d) => { per[d] = { n: 0, u: new Set<string>() }; });
    vs.forEach((v) => { const d = fmtDay(v.t); if (per[d]) { per[d].n += 1; per[d].u.add(v.v); } });
    const max = Math.max(1, ...days.map((d) => per[d].n));
    const uniq = new Set(vs.map((v) => v.v)).size; const signed = vs.filter((v) => v.u).length;
    const pages: Record<string, number> = {}; vs.forEach((v) => { pages[v.p] = (pages[v.p] || 0) + 1; });
    const top = Object.keys(pages).sort((a, b) => pages[b] - pages[a]).slice(0, 6);
    const ex = real.data ? real.data.exams.length : 0;
    const demo = db.users().some((u) => u.demo);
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
        {demo ? <p className="fn-tools-count" role="note">Demo students are switched on and are left out of every number above. Remove them when you are done looking.</p> : null}
        <PremiumRequestsCard onChange={onChange} />
        <FundamentalsCard />
        {us.length === 0 ? sample : null}
        <h2 className="fn-h3">Visits, last 14 days</h2>
        <div className="fn-bars" role="img" aria-label="Visits per day for the last 14 days">
            {days.map((d) => <div key={d} className="fn-bar-col" title={`${d}: ${per[d].n} visits, ${per[d].u.size} visitors`}><span className="fn-bar-fill" style={{ height: `${Math.max(2, (per[d].n / max) * 100)}%` }} /><span className="fn-bar-lbl">{d.slice(8)}</span></div>)}
        </div>
        <p className="fn-tools-count">{signed} of {vs.length} visits were by signed-in students. {real.ready ? `${ex} exams taken by students.` : 'Reading exams from the database...'}</p>
        <h2 className="fn-h3">Most visited pages</h2>
        {top.length ? <ul className="fn-recent">{top.map((p) => <li key={p}><span>{PAGE_NAME[p] || p}</span><span>{pages[p]}</span></li>)}</ul> : <p className="fn-sub">No visits recorded yet.</p>}
        {us.length === 0 ? null : sample}
    </div>;
}

function CopyButton({ text, label }: { text: string; label?: string }) {
    const [done, setDone] = React.useState(false);
    const copy = () => {
        const fallback = () => {
            try {
                const ta = document.createElement('textarea');
                ta.value = text; ta.setAttribute('readonly', 'true');
                ta.style.position = 'fixed'; ta.style.opacity = '0';
                document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
                setDone(true);
            } catch (_e) { setDone(false); }
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => setDone(true), fallback);
        else fallback();
        window.setTimeout(() => setDone(false), 1800);
    };
    return <button type="button" className="fn-btn fn-btn-sm fn-btn-line fn-copy" onClick={copy} aria-label={`Copy ${text}`}>{done ? 'Copied' : (label || 'Copy')}</button>;
}

/* Students who asked for premium from the premium page. A code is made here and copied
   straight to the clipboard; the request is closed only when the founder says it is sent. */
function PremiumRequestsCard({ onChange }: { onChange: () => void }) {
    const [busy, setBusy] = React.useState('');
    const [msg, setMsg] = React.useState('');
    const all = db.requests();
    const open = all.filter((r) => r.status === 'new').sort((a, b) => b.createdAt - a.createdAt);
    const done = all.filter((r) => r.status === 'done').sort((a, b) => (b.handledAt || 0) - (a.handledAt || 0)).slice(0, 4);
    const who = (uid: string, email: string) => { const u = db.users().find((x) => x.id === uid); const n = u ? `${u.first} ${u.family}`.trim() : ''; return n || email; };
    const check = async () => { setBusy('check'); setMsg(''); await db.refreshRequests(); setBusy(''); onChange(); };
    const make = async (id: string) => { setBusy(id); setMsg(''); const code = await db.codeForRequest(id); setBusy(''); if (!code) setMsg('The code could not be made. Try again.'); onChange(); };
    const finish = async (id: string) => { setBusy(id); await db.finishRequest(id); setBusy(''); onChange(); };
    return <div className="fn-card fn-codebox">
        <h2 className="fn-h3 fn-tight">Premium requests</h2>
        <p className="fn-sub">Students who asked for premium from the premium page. Make a code, send it to their email, then mark the request done.</p>
        <div className="fn-actions"><button type="button" className="fn-btn fn-btn-sm fn-btn-line" disabled={busy === 'check'} onClick={check}>{busy === 'check' ? 'Checking...' : 'Check for new requests'}</button></div>
        {msg ? <p className="fn-error" role="alert">{msg}</p> : null}
        {open.length === 0 ? <p className="fn-tools-count">No open requests right now.</p> : null}
        {open.length ? <ul className="fn-requests">{open.map((r) => <li key={r.id} className="fn-request">
            <div className="fn-request-top"><strong>{who(r.userId, r.email)}</strong><span className="fn-tools-count">{fmtDate(r.createdAt)}</span></div>
            <p className="fn-sub fn-wrapword">{r.email}</p>
            {r.note ? <p className="fn-request-note">{r.note}</p> : null}
            {r.code ? <div className="fn-made" role="status">
                <span>Code <strong className="fn-code">{r.code}</strong> is ready. Send it to {r.email}.</span>
                <CopyButton text={r.code} label="Copy code" />
            </div> : null}
            <div className="fn-actions">
                <button type="button" className="fn-btn fn-btn-sm" disabled={busy === r.id} onClick={() => make(r.id)}>{busy === r.id ? 'Working...' : r.code ? 'Make another code' : 'Make a code'}</button>
                <button type="button" className="fn-btn fn-btn-sm fn-btn-line" disabled={busy === r.id} onClick={() => finish(r.id)}>Mark done</button>
            </div>
        </li>)}</ul> : null}
        {done.length ? <React.Fragment>
            <h3 className="fn-h3">Answered</h3>
            <ul className="fn-recent">{done.map((r) => <li key={r.id}><span>{who(r.userId, r.email)}{r.code ? ` · ${r.code}` : ''}</span><span>{fmtDate(r.handledAt || r.createdAt)}</span></li>)}</ul>
        </React.Fragment> : null}
    </div>;
}

/* Real activity for every student, read from the database once when the tab opens.
   The browser's own store only ever holds this browser, so it is not used for counts. */
type AllP = Awaited<ReturnType<typeof db.allProgress>>;
function useAllProgress() {
    const [data, setData] = React.useState<AllP | null>(null);
    React.useEffect(() => { let gone = false; db.allProgress().then((d) => { if (!gone) setData(d); }); return () => { gone = true; }; }, []);
    const per = React.useMemo(() => {
        const out: Record<string, { answered: number; right: number; exams: number; last: number }> = {};
        const row = (id: string) => { out[id] = out[id] || { answered: 0, right: 0, exams: 0, last: 0 }; return out[id]; };
        (data ? data.answers : []).forEach((a) => { const r = row(a.userId); r.answered += 1; if (a.correct) r.right += 1; if (a.at > r.last) r.last = a.at; });
        (data ? data.exams : []).forEach((e) => { const r = row(e.userId); r.exams += 1; if (e.takenAt > r.last) r.last = e.takenAt; });
        (data ? data.visits : []).forEach((v) => { const r = row(v.userId); if (v.at > r.last) r.last = v.at; });
        return out;
    }, [data]);
    return { ready: data !== null, per, data };
}

/* Deleting an account cannot be undone, so it always takes two taps and the student's
   invitation code typed out, whether it is opened from the list or from the record. One
   component for both, so the words and the cleanup are identical. */
function DeleteStudentConfirm({ uid, onDeleted, onCancel }: { uid: string; onDeleted: () => void; onCancel: () => void }) {
    const u = db.users().find((x) => x.id === uid);
    const [typed, setTyped] = React.useState('');
    const [deleting, setDeleting] = React.useState(false);
    const [problem, setProblem] = React.useState('');
    const remove = async () => {
        setDeleting(true); setProblem('');
        const bad = await db.deleteStudent(uid);
        if (bad) { setDeleting(false); setProblem(bad); return; }
        onDeleted();
    };
    return <React.Fragment>
        <p className="fn-tools-count">Type their invitation code <strong className="fn-code">{u ? u.code : ''}</strong> to confirm.</p>
        <div className="fn-actions">
            <input className="fn-input" type="text" value={typed} placeholder="Type the invitation code" aria-label="Type the student invitation code to confirm deletion" autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
            <button type="button" className="fn-btn fn-btn-sm fn-btn-danger-solid" disabled={deleting || !u || !u.code || typed.trim().toUpperCase() !== u.code.trim().toUpperCase()} onClick={remove}>{deleting ? 'Deleting...' : `Yes, delete ${u ? u.first : 'this student'} for good`}</button>
            <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={onCancel}>Keep the account</button>
        </div>
        {problem ? <p className="fn-error" role="alert">{problem}</p> : null}
    </React.Fragment>;
}

/* ── one student's record: how this student is doing, read live from the database ── */
type Rec = Awaited<ReturnType<typeof db.studentRecord>>;

function StudentRecordView({ uid, onBack, onDeleted }: { uid: string; onBack: () => void; onDeleted: () => void }) {
    const u = db.users().find((x) => x.id === uid);
    const [rec, setRec] = React.useState<Rec | null>(null);
    const [sure, setSure] = React.useState(false);
    React.useEffect(() => { let gone = false; db.studentRecord(uid).then((r) => { if (!gone) setRec(r); }); return () => { gone = true; }; }, [uid]);

    /* The database stores question_id as text; the free bank's ids are numbers in the app,
       so both sides are compared as text. A question that cannot be placed is left out
       rather than guessed into another subject: a topic appears only when a question in
       that topic was really answered. */
    const topicOf = (bank: string, qid: string): string => {
        const id = String(qid);
        if (bank === 'fundamentals') {
            const q = FQ.find((x) => String(x.i) === id);
            return q ? q.t : '';
        }
        const i = QBYID[id];
        return i === undefined ? '' : Q[i].t;
    };
    const answers = rec ? rec.answers : [];
    const right = answers.filter((a) => a.correct).length;
    const wrong = answers.length - right;
    const acc = answers.length ? Math.round((right / answers.length) * 100) : 0;
    const byTopic: Record<string, { n: number; r: number }> = {};
    let unplaced = 0;
    answers.forEach((a) => {
        const t = topicOf(a.bank, a.questionId);
        if (!t) { unplaced += 1; return; }
        byTopic[t] = byTopic[t] || { n: 0, r: 0 };
        byTopic[t].n += 1;
        if (a.correct) byTopic[t].r += 1;
    });
    const topics = Object.keys(byTopic).map((t) => ({ t, n: byTopic[t].n, r: byTopic[t].r, acc: Math.round((byTopic[t].r / byTopic[t].n) * 100) })).sort((a, b) => a.acc - b.acc || b.n - a.n);
    /* last active is the newest of anything they did: an answer, an exam, or a visit */
    const lastActive = rec ? Math.max(0,
        ...rec.answers.map((a) => a.at),
        ...rec.exams.map((e) => e.takenAt),
        ...rec.visits.map((v) => v.at)) : 0;
    const examAvg = rec && rec.exams.length ? Math.round((rec.exams.reduce((s, e) => s + (e.questions ? e.correct / e.questions : 0), 0) / rec.exams.length) * 100) : 0;

    return <div>
        <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={onBack}>Back to students</button>
        <h2 className="fn-h3">{u ? `${u.first} ${u.family}` : 'Student'}</h2>
        <p className="fn-sub">{u ? u.email : ''}</p>
        {!rec ? <p className="fn-tools-count">Reading the record...</p> : <React.Fragment>
            <ul className="fn-recent fn-record">
                <li><span>Joined</span><span>{u ? fmtDate(u.createdAt) : ''}</span></li>
                <li><span>Plan</span><span>{u && u.premium ? 'Premium' : 'Free'}</span></li>
                <li><span>Their invitation card</span><span className="fn-code">{u ? u.code : ''}</span></li>
                <li><span>Premium code used</span><span>{rec.code ? rec.code.code : 'none'}</span></li>
                <li><span>Last active</span><span>{lastActive ? fmtDate(lastActive) : 'never'}</span></li>
                <li><span>Daily-question streak</span><span>not tracked by the app</span></li>
            </ul>

            <h3 className="fn-h3 fn-tight">Questions</h3>
            <ul className="fn-recent fn-record">
                <li><span>Answered</span><span>{answers.length}</span></li>
                <li><span>Right</span><span>{right}</span></li>
                <li><span>Wrong</span><span>{wrong}</span></li>
                <li><span>Accuracy</span><span>{answers.length ? `${acc}%` : 'no answers yet'}</span></li>
            </ul>

            <h3 className="fn-h3 fn-tight">By topic</h3>
            {topics.length === 0 ? <p className="fn-tools-count">No answers yet, so nothing to split.</p> : <ul className="fn-recent fn-record">
                {topics.map((t) => <li key={t.t}><span>{t.t}</span><span>{t.r} of {t.n} right · {t.acc}%</span></li>)}
            </ul>}
            {unplaced ? <p className="fn-tools-count">{unplaced} answer{unplaced === 1 ? '' : 's'} could not be placed in a topic and {unplaced === 1 ? 'is' : 'are'} not shown above.</p> : null}

            <h3 className="fn-h3 fn-tight">Exams</h3>
            {rec.exams.length === 0 ? <p className="fn-tools-count">No exams taken.</p> : <ul className="fn-recent fn-record">
                <li><span>Exams taken</span><span>{rec.exams.length}</span></li>
                <li><span>Average score</span><span>{examAvg}%</span></li>
                {rec.exams.slice().reverse().slice(0, 8).map((e, i) => <li key={i}><span>{fmtDate(e.takenAt)} · {e.mode}{e.timed ? ' · timed' : ''}</span><span>{e.correct}/{e.questions}</span></li>)}
            </ul>}

            <h3 className="fn-h3 fn-tight">Pages opened</h3>
            {rec.visits.length === 0 ? <p className="fn-tools-count">No pages recorded for this account.</p> : <ul className="fn-recent fn-record">
                <li><span>First visit</span><span>{fmtDate(rec.visits[0].at)}</span></li>
                <li><span>Last visit</span><span>{fmtDate(rec.visits[rec.visits.length - 1].at)}</span></li>
                {rec.visits.slice(-14).reverse().map((v, i) => <li key={i}><span>{PAGE_NAME[v.path] || v.path}</span><span>{fmtDate(v.at)}</span></li>)}
            </ul>}

            <h3 className="fn-h3 fn-tight">Certificates</h3>
            {rec.certs.length === 0 ? <p className="fn-tools-count">None printed.</p> : <ul className="fn-recent fn-record">
                {rec.certs.slice().reverse().slice(0, 6).map((c) => <li key={c.id}><span>{c.name} · {c.mode}</span><span>{c.correct}/{c.questions} · {fmtDate(c.issuedAt)}</span></li>)}
            </ul>}
            <h3 className="fn-h3 fn-tight">Not tracked yet</h3>
            <ul className="fn-recent fn-record">
                <li><span>Files opened</span><span>not tracked</span></li>
                <li><span>Dictionary lookups</span><span>not tracked</span></li>
                <li><span>Daily question history</span><span>not tracked</span></li>
                <li><span>Quiz attempts</span><span>not tracked (exams are)</span></li>
            </ul>

            <h3 className="fn-h3 fn-tight">Delete this student</h3>
            <p className="fn-sub">This removes the account itself, and with it their answers, exams, certificates and the record of the pages they opened. Any invitation code they used becomes free again. There is no undo.</p>
            {!sure
                ? <div className="fn-actions"><button type="button" className="fn-btn fn-btn-sm fn-btn-danger" onClick={() => setSure(true)}>Delete this student</button></div>
                : <DeleteStudentConfirm uid={uid} onDeleted={onDeleted} onCancel={() => setSure(false)} />}
        </React.Fragment>}
    </div>;
}

/* Granting or removing premium is two taps and always names the student: a single tap that
   wrote is how a mis-tap once handed a real student a free month. */
function PremiumControls({ u, codes, setCodes, onChange }: { u: db.User; codes: db.PremiumCode[]; setCodes: (c: db.PremiumCode[]) => void; onChange: () => void }) {
    const [step, setStep] = React.useState<'' | 'length' | 'sure' | 'remove'>('');
    const [months, setMonths] = React.useState(1);
    const [busy, setBusy] = React.useState(false);
    const name = `${u.first} ${u.family}`;
    const end = () => { const d = new Date(); d.setMonth(d.getMonth() + months); return d.getTime(); };
    const grant = async () => {
        setBusy(true);
        await db.grantPremium(u.id, months);
        setBusy(false); setStep(''); onChange();
    };
    const remove = async () => {
        setBusy(true);
        db.patchUser(u.id, { premium: false });
        /* the code that gave this premium is marked dead, so it never reads "used" for a
           student who no longer has premium */
        const mine = codes.find((x) => x.usedBy === u.id && !x.revoked);
        if (mine) { await db.revokeCode(mine.code); setCodes(db.codes()); }
        setBusy(false); setStep(''); onChange();
    };
    if (u.premium) {
        if (step !== 'remove') return <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => setStep('remove')}>Remove premium</button>;
        const used = codes.find((x) => x.usedBy === u.id);
        return <React.Fragment>
            <span className="fn-tools-count">Remove premium from {name}?{used ? ` The code ${used.code} that gave it to them is revoked too.` : ''} Their progress stays.</span>
            <button type="button" className="fn-btn fn-btn-sm" disabled={busy} onClick={remove}>{busy ? 'Removing...' : `Yes, remove it from ${u.first}`}</button>
            <button type="button" className="fn-btn fn-btn-sm fn-btn-line" disabled={busy} onClick={() => setStep('')}>Keep premium</button>
        </React.Fragment>;
    }
    if (step === '') return <button type="button" className="fn-btn fn-btn-sm" onClick={() => setStep('length')}>Grant premium</button>;
    if (step === 'length') return <React.Fragment>
        <span className="fn-tools-count">How long should {name} have premium?</span>
        <button type="button" className="fn-btn fn-btn-sm" onClick={() => { setMonths(1); setStep('sure'); }}>One month</button>
        <button type="button" className="fn-btn fn-btn-sm" onClick={() => { setMonths(12); setStep('sure'); }}>One year</button>
        <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => setStep('')}>Cancel</button>
    </React.Fragment>;
    return <React.Fragment>
        <span className="fn-tools-count">Give {name} {months === 12 ? 'one year' : 'one month'} of premium? It runs to {fmtDate(end())} and their card shows that end date.</span>
        <button type="button" className="fn-btn fn-btn-sm" disabled={busy} onClick={grant}>{busy ? 'Giving...' : `Yes, give ${months === 12 ? 'one year' : 'one month'}`}</button>
        <button type="button" className="fn-btn fn-btn-sm fn-btn-line" disabled={busy} onClick={() => setStep('length')}>Back</button>
        <button type="button" className="fn-btn fn-btn-sm fn-btn-line" disabled={busy} onClick={() => setStep('')}>Cancel</button>
    </React.Fragment>;
}

/* A set-password link is for the student, so it must point at the public site even when
   the founder makes it from the control room, which lives on its own path. */
function setPasswordUrl(token: string, email?: string | null) {
    const path = window.location.pathname.replace(/ke7651238f0\/?$/, 'demo/');
    const keep = email ? `&e=${encodeURIComponent(email)}` : '';
    return `${window.location.origin}${path}#/set-password?t=${encodeURIComponent(token)}${keep}`;
}

/* ── the conversation with one student ────────────────────
   The whole history between the founder and this student: their questions, his broadcasts
   and prizes, and everything he has sent. Text, a voice note recorded here, a picture or a
   file all land in that student's own chat with the bot. Nothing here is visible to any
   other student. */
function FounderThread({ uid, name, onSent, onBack, focus }: { uid: string; name: string; onSent: () => void; onBack?: () => void; focus?: boolean }) {
    const [turns, setTurns] = React.useState<Awaited<ReturnType<typeof db.thread>>>([]);
    const [urls, setUrls] = React.useState<Record<string, string>>({});
    const [draft, setDraft] = React.useState('');
    const [busy, setBusy] = React.useState('');
    const [msg, setMsg] = React.useState('');
    const [rec, setRec] = React.useState<MediaRecorder | null>(null);
    const [ask, setAsk] = React.useState(false);
    /* the waiting page's ticket for this student's open request, if he filed one from the
       forgotten-password screen: the link carries it so his page opens by itself */
    const [waiter, setWaiter] = React.useState<{ token: string; email: string; id: number } | null>(null);
    const boxRef = React.useRef<HTMLDivElement | null>(null);
    const fileRef = React.useRef<HTMLInputElement | null>(null);
    const taRef = React.useRef<HTMLTextAreaElement | null>(null);
    React.useEffect(() => { if (focus && taRef.current) { taRef.current.focus(); } }, [focus, uid]);

    const load = React.useCallback(async () => {
        const rows = await db.thread(uid);
        setTurns(rows);
        /* a picture or a voice note is fetched through a short-lived signed link */
        const need = rows.filter((r) => r.mediaPath && !urls[r.mediaPath]);
        if (need.length) {
            const found: Record<string, string> = {};
            for (const r of need) { const url = await db.mediaUrl(r.mediaPath!); if (url) found[r.mediaPath!] = url; }
            if (Object.keys(found).length) setUrls((old) => ({ ...old, ...found }));
        }
        void db.threadRead(uid);
        const open = await remote.adminResetRequests();
        const mine = open.find((r) => !r.handledAt && r.uid === uid);
        setAsk(!!mine);
        setWaiter(mine ? { token: mine.waiter || '', email: mine.email, id: mine.id } : null);
    }, [uid, urls]);

    React.useEffect(() => { void load(); }, [uid]);
    React.useEffect(() => {
        const t = window.setInterval(() => { void load(); }, 6000);
        return () => window.clearInterval(t);
    }, [load]);
    React.useEffect(() => { const el = boxRef.current; if (el) el.scrollTop = el.scrollHeight; }, [turns]);

    const sendText = async () => {
        setMsg('');
        const text = draft.trim();
        if (!text) { setMsg('Write something first, then tap Send.'); return; }
        setBusy('text');
        let problem: string | null = null;
        try { problem = await db.threadSend(uid, text); } catch (e) { problem = 'Could not send that.'; }
        setBusy('');
        if (problem) { setMsg(`The message did not go: ${problem}`); return; }
        setDraft(''); await load(); onSent();
    };

    /* the answer to a forgotten-password request: mint a one-time link and send it in the
       thread itself, so the whole conversation with that student stays in one place */
    const sendResetLink = async () => {
        setMsg('');
        setBusy('link');
        const token = await db.makePasswordLink(uid, waiter && waiter.token ? waiter.token : null);
        if (!token) { setBusy(''); setMsg('The link could not be made. Try again.'); return; }
        const url = setPasswordUrl(token, waiter ? waiter.email : null);
        const problem = await db.threadSend(uid, `Forgotten password link. Open this and choose a new password. It works once and lasts 24 hours: ${url}`);
        setBusy('');
        if (problem) { setMsg(`The link was made but the message did not go: ${problem}`); return; }
        /* the request is answered, so it leaves the requests list */
        if (waiter) { await remote.closeResetRequest(waiter.id, false); setWaiter(null); }
        setAsk(false); await load(); onSent();
    };

    const sendFile = async (file: File) => {
        setMsg(''); setBusy('file');
        const r = await db.threadSendMedia(uid, 'founder', draft.trim(), file);
        setBusy('');
        if (r.problem) { setMsg(r.problem); return; }
        setDraft(''); await load(); onSent();
    };

    /* a voice note recorded here, on whatever device the founder is using */
    const startRec = async () => {
        setMsg('');
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const r = new MediaRecorder(stream);
            const chunks: BlobPart[] = [];
            r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
            r.onstop = () => {
                stream.getTracks().forEach((t) => t.stop());
                const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' });
                const file = new File([blob], `voice-${Date.now()}.webm`, { type: blob.type });
                void sendFile(file);
            };
            r.start();
            setRec(r);
        } catch (_e) { setMsg('The microphone is not available here. Attach a recording instead.'); }
    };
    const stopRec = () => { if (rec) { rec.stop(); setRec(null); } };

    return <div className="fn-thr">
        <p className="fn-desk-head">Conversation with {name}</p>
        <div className="fn-thr-body" ref={boxRef}>
            {turns.length === 0 ? <p className="fn-tools-count">Nothing yet. Whatever you send lands in their chat with the bot, and their answers show here.</p>
                : turns.map((t) => <div key={t.id} className={`fn-thr-msg ${t.me ? 'is-me' : 'is-them'}`}>
                    <div className="fn-thr-bubble">
                        {t.mediaPath && t.mediaKind === 'image' && urls[t.mediaPath] ? <img className="fn-thr-img" src={urls[t.mediaPath]} alt={t.mediaName || 'Picture'} /> : null}
                        {t.mediaPath && t.mediaKind === 'voice' && urls[t.mediaPath] ? <audio className="fn-thr-audio" controls src={urls[t.mediaPath]} /> : null}
                        {t.mediaPath && t.mediaKind === 'file' && urls[t.mediaPath] ? <a className="fn-thr-file" href={urls[t.mediaPath]} target="_blank" rel="noopener noreferrer">{t.mediaName || 'File'}</a> : null}
                        {t.body ? <p>{t.body}</p> : null}
                        <span className="fn-thr-time">{fmtDay(t.at)} {new Date(t.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            {t.me ? <span className={`fn-tick${t.seenAt ? ' is-seen' : ''}`} aria-label={t.seenAt ? 'read' : t.deliveredAt ? 'delivered' : 'sent'}>{t.seenAt || t.deliveredAt ? '\u2713\u2713' : '\u2713'}</span> : null}
                        </span>
                    </div>
                </div>)}
        </div>
        <textarea ref={taRef} className="fn-input fn-ta" rows={3} value={draft} placeholder={`Message ${name}`} aria-label={`Message ${name}`} onChange={(e) => setDraft(e.target.value)} />
        {ask ? <div className="fn-askbox">
            <p className="fn-tools-count">This student asked for a new password. Send them a one-time link here, and it lands in their chat.</p>
            <button type="button" className="fn-btn fn-btn-sm" disabled={busy === 'link'} onClick={sendResetLink}>{busy === 'link' ? 'Making...' : 'Send the one-time link'}</button>
        </div> : null}
        <div className="fn-actions">
            <button type="button" className="fn-btn fn-btn-sm" disabled={busy === 'text'} onClick={sendText}>{busy === 'text' ? 'Sending...' : 'Send'}</button>
            <button type="button" className="fn-btn fn-btn-sm fn-btn-line" disabled={busy === 'file'} onClick={() => fileRef.current && fileRef.current.click()}>{busy === 'file' ? 'Sending...' : 'Picture or file'}</button>
            {rec ? <button type="button" className="fn-btn fn-btn-sm fn-btn-danger" onClick={stopRec}>Stop and send</button>
                : <button type="button" className="fn-btn fn-btn-sm fn-btn-line" disabled={busy === 'file'} onClick={startRec}>Record a voice note</button>}
        </div>
        <input ref={fileRef} type="file" accept="image/*,audio/*,.pdf,.doc,.docx" style={{ display: 'none' }} onChange={(e) => {
            const f = e.target.files && e.target.files[0];
            if (f) void sendFile(f);
            e.target.value = '';
        }} />
        {msg ? <p className="fn-error" role="alert">{msg}</p> : null}
    </div>;
}

/* ── the desk under one student ───────────────────────────
   What this student got wrong next to what they got right, a message the founder writes and
   sends into their chat, and a prize: days of premium with the last day written out, which
   also lands in the chat as a badge. Everything here reads the student's own rows; nothing
   is guessed from this browser's copy. */
function StudentDesk({ u, onChange }: { u: db.User; onChange: () => void }) {
    const [rec, setRec] = React.useState<Awaited<ReturnType<typeof db.studentRecord>> | null>(null);
    const [daily, setDaily] = React.useState<{ questionId: string; ok: boolean; day: string }[]>([]);
    const [draft, setDraft] = React.useState('');
    const [touched, setTouched] = React.useState(false);
    const [note, setNote] = React.useState('');
    const [days, setDays] = React.useState(0);
    const [busy, setBusy] = React.useState('');
    const [msg, setMsg] = React.useState('');
    const [sent, setSent] = React.useState('');
    const [pw, setPw] = React.useState('');
    const [pwStep, setPwStep] = React.useState<'' | 'temp'>('');
    const [pwMsg, setPwMsg] = React.useState('');

    /* Two ways out of a forgotten password. The first emails the student a link so they set
       their own. The second sets a temporary password the founder typed himself; the box is
       the only place it is ever shown, and it is not saved anywhere. */
    const mailReset = async () => {
        setPwMsg(''); setSent('');
        if (!u.email) { setPwMsg('This account has no email on it, so a link cannot be sent. Use a temporary password.'); return; }
        setBusy('mail');
        const problem = await remote.emailResetLink(u.email);
        setBusy('');
        if (problem) { setPwMsg(`The link did not go: ${problem}`); return; }
        setSent(`Reset link sent to ${u.email}. The student sets their own password from it.`);
    };
    const setTemp = async () => {
        setPwMsg(''); setSent('');
        if (pw.trim().length < 8) { setPwMsg('The temporary password needs 8 characters or more.'); return; }
        setBusy('temp');
        const problem = await remote.setTempPassword(u.id, pw);
        setBusy('');
        if (problem) { setPwMsg(`The password was not set: ${problem}`); return; }
        setSent(`Temporary password set for ${u.first || u.email}. Read it to them: ${pw.trim()} - the site asks them to choose their own the next time they sign in.`);
        setPw(''); setPwStep('');
    };

    /* a question's words come from the bank the site ships, matched by the id the answer was
       saved under; the free area keeps its own bank, so both are looked in */
    const findQ = React.useCallback((id: string) => {
        const idx = QBYID[id];
        if (idx !== undefined && Q[idx]) return Q[idx];
        return FQ.find((x) => x.i === id);
    }, []);

    React.useEffect(() => {
        let gone = false;
        (async () => {
            const [r, d] = await Promise.all([db.studentRecord(u.id), remote.studentDailyAnswers(u.id)]);
            if (gone) return;
            setRec(r); setDaily(d);
        })();
        return () => { gone = true; };
    }, [u.id]);

    const answers = rec ? rec.answers : [];
    const right = answers.filter((a) => a.correct);
    const wrong = answers.filter((a) => !a.correct).sort((a, b) => b.at - a.at);
    const dailyWrong = daily.filter((d) => !d.ok);
    const name = u.first || 'there';

    const buildDraft = () => {
        const total = answers.length;
        const pct = total ? Math.round((right.length / total) * 100) : 0;
        const lines = [total
            ? `Hi ${name}. Here is where you stand in the question bank: ${total} answered, ${right.length} right (${pct}%).`
            : `Hi ${name}. You have not answered a question yet. Start with the daily quiz: ten answers put you on the board.`];
        if (wrong.length) {
            lines.push(`${wrong.length} to fix:`);
            wrong.slice(0, 5).forEach((w) => { const q = findQ(w.questionId); if (q) lines.push(`- ${q.s}`); });
            lines.push('Open the question bank and practise those, then try the daily quiz again.');
        } else if (total) {
            lines.push('Nothing wrong so far. Keep the daily quiz going.');
        }
        return lines.join('\n');
    };

    const send = async () => {
        setMsg(''); setSent('');
        if (!draft.trim()) { setMsg('Write the message first.'); return; }
        setBusy('send');
        const problem = await remote.sendToStudent(u.id, draft);
        setBusy('');
        if (problem) { setMsg(`The message did not go: ${problem}`); return; }
        setSent(`Sent to ${u.first || 'the student'}'s chat.`);
        setTouched(false);
    };

    const prize = async () => {
        setMsg(''); setSent('');
        setBusy('prize');
        const r = await remote.givePrize(u.id, days, note);
        setBusy('');
        if (r.problem || !r.until) { setMsg(`The prize did not go: ${r.problem || 'no answer from the database'}`); return; }
        db.patchUser(u.id, { premium: true, premiumUntil: Date.parse(r.until) });
        setDays(0); setNote('');
        setSent(`Prize given. Premium runs to ${fmtDate(Date.parse(r.until))}, and the student has the badge in their chat.`);
        onChange();
    };

    const endFor = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getTime(); };

    return <div className="fn-desk">
        {!rec ? <p className="fn-tools-count">Reading their answers...</p> : <React.Fragment>
            <p className="fn-subject-meta">{answers.length === 0 ? 'No question-bank answers yet.' : `${answers.length} answered · ${right.length} right · ${wrong.length} wrong`}{daily.length ? ` · daily quiz: ${daily.filter((d) => d.ok).length} of ${daily.length} right` : ''}</p>
            {wrong.length ? <div>
                <p className="fn-desk-head">To fix</p>
                <ul className="fn-ans">
                    {wrong.slice(0, 6).map((w, i) => {
                        const q = findQ(w.questionId);
                        return <li key={`${w.questionId}-${i}`}>
                            <span className="fn-ans-q">{q ? q.s : w.questionId}</span>
                            {q ? <span className="fn-ans-pick">They picked {KEYS[w.choice === null || w.choice === undefined ? q.k : w.choice]}{w.choice !== null && w.choice !== undefined && q.o[w.choice] ? `: ${q.o[w.choice]}` : ''}</span> : null}
                            {q ? <span className="fn-ans-right">Right: {KEYS[q.k]}: {q.o[q.k]}</span> : null}
                        </li>;
                    })}
                </ul>
                {wrong.length > 6 ? <p className="fn-tools-count">{wrong.length - 6} more wrong, newest first.</p> : null}
            </div> : null}
            {dailyWrong.length ? <div>
                <p className="fn-desk-head">Wrong in the daily quiz</p>
                <ul className="fn-ans">
                    {dailyWrong.slice(0, 4).map((d, i) => {
                        const q = findQ(d.questionId);
                        return <li key={`${d.questionId}-${i}`}>
                            <span className="fn-ans-q">{q ? q.s : d.questionId}</span>
                            {q ? <span className="fn-ans-right">Right: {KEYS[q.k]}: {q.o[q.k]}</span> : null}
                        </li>;
                    })}
                </ul>
            </div> : null}
            {right.length ? <div>
                <p className="fn-desk-head">Right</p>
                <ul className="fn-ans">
                    {right.slice(0, 4).map((r0, i) => { const q = findQ(r0.questionId); return <li key={`${r0.questionId}-${i}`}><span className="fn-ans-q">{q ? q.s : r0.questionId}</span></li>; })}
                </ul>
                {right.length > 4 ? <p className="fn-tools-count">{right.length - 4} more right.</p> : null}
            </div> : null}
        </React.Fragment>}

        <div className="fn-desk-box">
            <FounderThread uid={u.id} name={[u.first, u.family].filter(Boolean).join(' ') || u.email || 'this student'} onSent={onChange} />
        </div>

        <div className="fn-desk-box">
            <p className="fn-desk-head">Prize</p>
            <p className="fn-tools-count">Days of premium, added on top of what they have, with the last day on their card and a badge in their chat.</p>
            <div className="fn-actions">
                {[7, 30, 90].map((n) => <button key={n} type="button" className={days === n ? 'fn-btn fn-btn-sm' : 'fn-btn fn-btn-sm fn-btn-line'} onClick={() => setDays(days === n ? 0 : n)}>{n} days</button>)}
            </div>
            {days ? <React.Fragment>
                <label className="fn-field"><span>What it is for (optional, shown in their chat)</span><input className="fn-input" value={note} placeholder="Ten correct in a row" onChange={(e) => setNote(e.target.value)} /></label>
                <p className="fn-tools-count">Give {u.first || 'this student'} {days} days? Premium runs to {fmtDate(endFor(days))}.</p>
                <div className="fn-actions">
                    <button type="button" className="fn-btn fn-btn-sm" disabled={busy === 'prize'} onClick={prize}>{busy === 'prize' ? 'Giving...' : `Yes, give ${days} days`}</button>
                    <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => setDays(0)}>Cancel</button>
                </div>
            </React.Fragment> : null}
        </div>
        <div className="fn-desk-box">
            <p className="fn-desk-head">Password</p>
            <p className="fn-tools-count">A saved password cannot be read back: only a hash is kept. These two replace it.</p>
            <div className="fn-actions">
                <button type="button" className="fn-btn fn-btn-sm fn-btn-line" disabled={busy === 'mail'} onClick={mailReset}>{busy === 'mail' ? 'Sending...' : 'Email a reset link'}</button>
                <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => { setPwStep(pwStep === 'temp' ? '' : 'temp'); setPwMsg(''); }}>{pwStep === 'temp' ? 'Hide' : 'Set a temporary password'}</button>
            </div>
            {pwStep === 'temp' ? <React.Fragment>
                <label className="fn-field"><span>Temporary password (8 or more characters)</span><input className="fn-input" value={pw} autoComplete="off" spellCheck={false} placeholder="Type one, then read it to the student" onChange={(e) => setPw(e.target.value)} /></label>
                <p className="fn-tools-count">Set it for {u.first || u.email}. They can change it themselves afterwards from the sign-in page.</p>
                <div className="fn-actions">
                    <button type="button" className="fn-btn fn-btn-sm" disabled={busy === 'temp'} onClick={setTemp}>{busy === 'temp' ? 'Setting...' : 'Set this password'}</button>
                    <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => { setPwStep(''); setPw(''); setPwMsg(''); }}>Cancel</button>
                </div>
            </React.Fragment> : null}
            <div className="fn-actions">
                <button type="button" className="fn-btn fn-btn-sm fn-btn-line" disabled={busy === 'link'} onClick={async () => {
                    setPwMsg(''); setSent(''); setBusy('link');
                    const token = await db.makePasswordLink(u.id);
                    setBusy('');
                    if (!token) { setPwMsg('The link could not be made. Try again.'); return; }
                    const url = setPasswordUrl(token, u.email);
                    setSent(`One-time link, good for 24 hours and one use. Send it to ${u.first || u.email}: ${url}`);
                }}>{busy === 'link' ? 'Making...' : 'Make a one-time link'}</button>
            </div>
            <p className="fn-tools-count">A link works once and dies. Send it on WhatsApp; they open it and choose their own password, so you never see it.</p>
            {pwMsg ? <p className="fn-error" role="alert">{pwMsg}</p> : null}
        </div>
        {msg ? <p className="fn-error" role="alert">{msg}</p> : null}
        {sent ? <p className="fn-made" role="status">{sent}</p> : null}
    </div>;
}

/* ── reset requests ───────────────────────────────────────
   "Forgotten your password?" on the sign-in screen files one of these instead of sending
   mail. Newest first, with the name and the time; the founder makes a one-time link beside
   it, sends it himself, and the request closes when he copies the link. */
function ResetRequests({ onChange }: { onChange: () => void }) {
    const [rows, setRows] = React.useState<remote.ResetRequest[]>([]);
    const [busy, setBusy] = React.useState(0);
    const [link, setLink] = React.useState<{ id: number; url: string } | null>(null);
    const [msg, setMsg] = React.useState('');
    const load = React.useCallback(async () => { setRows(await remote.adminResetRequests()); }, []);
    React.useEffect(() => { void load(); }, [load]);
    const open = rows.filter((r) => !r.handledAt);
    const done = rows.filter((r) => r.handledAt);
    const mint = async (id: number, uid: string, waiter: string | null, email: string) => {
        setMsg(''); setBusy(id);
        const token = await db.makePasswordLink(uid, waiter);
        setBusy(0);
        if (!token) { setMsg('The link could not be made. Try again.'); return; }
        setLink({ id, url: setPasswordUrl(token, email) });
        await remote.closeResetRequest(id, false);
        await load(); onChange();
    };
    const close = async (id: number, dismiss: boolean) => {
        setBusy(id);
        const ok = await remote.closeResetRequest(id, dismiss);
        setBusy(0);
        if (!ok) { setMsg('That request could not be closed. Try again.'); return; }
        if (link && link.id === id) setLink(null);
        await load();
    };
    return <div className="fn-card fn-codebox">
        <h2 className="fn-h3 fn-tight">Password reset requests</h2>
        <p className="fn-sub">From "Forgotten your password?" on the sign-in screen. No mail is sent: make the one-time link and send it to them yourself. It works once and lasts 24 hours.</p>
        {open.length === 0 ? <p className="fn-tools-count">No open requests.</p> : <ul className="fn-recent">
            {open.map((r) => <li key={r.id}>
                <span>{r.name || r.email}<br /><span className="fn-tools-count">{r.email} · {fmtDate(r.at)} {new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></span>
                <span className="fn-codeside">
                    {r.uid
                        ? <button type="button" className="fn-btn fn-btn-sm" disabled={busy === r.id} onClick={() => mint(r.id, r.uid!, r.waiter || null, r.email)}>{busy === r.id ? 'Making...' : 'One-time link'}</button>
                        : <span className="fn-tools-count">no account with this address</span>}
                    <button type="button" className="fn-btn fn-btn-sm fn-btn-line" disabled={busy === r.id} onClick={() => close(r.id, true)}>Dismiss</button>
                </span>
            </li>)}
        </ul>}
        {link ? <div className="fn-made" role="status">
            <span>One-time link, 24 hours, one use. Send it on WhatsApp: <span className="fn-code" style={{ wordBreak: 'break-all' }}>{link.url}</span></span>
            <CopyButton text={link.url} label="Copy link" />
        </div> : null}
        {msg ? <p className="fn-error" role="alert">{msg}</p> : null}
        {done.length ? <p className="fn-tools-count">{done.length} handled, newest {fmtDate(done[0].at)}.</p> : null}
    </div>;
}

/* ── the founder's messenger ──────────────────────────────
   A round button in the corner of the control room, with the number of students waiting.
   Tapping it lists every registered student, newest message first, with the last line, the
   time and their unread count. Tapping a row opens that conversation with the same composer
   as the row view: text, picture, voice note. This is only ever drawn for the founder. */
function FounderMessenger() {
    const [open, setOpen] = React.useState(false);
    const [rows, setRows] = React.useState<Awaited<ReturnType<typeof db.threads>>>([]);
    const [sel, setSel] = React.useState<{ uid: string; name: string; focus?: boolean } | null>(null);
    const load = React.useCallback(async () => { setRows(await db.threads()); }, []);
    React.useEffect(() => { void load(); }, [load]);
    React.useEffect(() => {
        const t = window.setInterval(() => { void load(); }, 10000);
        return () => window.clearInterval(t);
    }, [load]);
    React.useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); setSel(null); } };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);
    const waiting = rows.reduce((n, r) => n + (r.unread || 0), 0);
    const when = (at: number | null) => {
        if (!at) return '';
        const d = new Date(at); const now = new Date();
        return d.toDateString() === now.toDateString()
            ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : `${d.getDate()}/${d.getMonth() + 1}`;
    };
    return <React.Fragment>
        <button type="button" className={`fn-msg-btn${open ? ' is-open' : ''}`} aria-expanded={open} aria-label={waiting ? `Messages, ${waiting} waiting` : 'Messages'} onClick={() => { setOpen(!open); setSel(null); if (!open) void load(); }}>
            <span aria-hidden="true">{open ? '\u00d7' : '\u2709'}</span>
            {!open && waiting > 0 ? <span className="fn-msg-badge" aria-hidden="true">{waiting > 9 ? '9+' : waiting}</span> : null}
        </button>
        {!open ? null : <React.Fragment>
            <div className="fn-help-scrim" onClick={() => { setOpen(false); setSel(null); }} />
            <section className="fn-msg-panel" role="dialog" aria-label="Messages">
                <header className="fn-msg-head">
                    {sel ? <button type="button" className="fn-msg-back" onClick={() => { setSel(null); void load(); }}>Back</button> : null}
                    <span className="fn-msg-title">{sel ? sel.name : 'Messages'}</span>
                    <button type="button" className="fn-msg-close" onClick={() => { setOpen(false); setSel(null); }}>Close</button>
                </header>
                {sel ? <div className="fn-msg-body">
                    <FounderThread uid={sel.uid} name={sel.name} onSent={load} focus={sel.focus} />
                </div> : <div className="fn-msg-body">
                    {rows.length === 0 ? <p className="fn-tools-count">No students yet.</p> : <ul className="fn-msg-list">
                        {rows.map((r) => <li key={r.uid}>
                            <button type="button" className="fn-msg-row" aria-label={`Open the conversation with ${r.name}`} onClick={() => setSel({ uid: r.uid, name: r.name })}>
                                <span className="fn-msg-avatar" aria-hidden="true">{(r.name || '?').trim().charAt(0).toUpperCase()}</span>
                                <span className="fn-msg-mid">
                                    <span className="fn-msg-name">{r.name}{r.unread ? <span className="fn-unread">{r.unread > 9 ? '9+' : r.unread}</span> : null}</span>
                                    <span className="fn-msg-last">{r.lastBody ? `${r.lastDir === 'out' ? '' : 'You: '}${r.lastBody.slice(0, 60)}` : 'No messages yet'}</span>
                                </span>
                                <span className="fn-msg-time">{when(r.lastAt)}</span>
                            </button>
                            <button type="button" className="fn-msg-quick" onClick={() => setSel({ uid: r.uid, name: r.name, focus: true })}>Message</button>
                        </li>)}
                    </ul>}
                </div>}
            </section>
        </React.Fragment>}
    </React.Fragment>;
}

function AdminStudents({ onChange }: { onChange: () => void }) {
    const [text, setText] = React.useState(''); const [open, setOpen] = React.useState<string | null>(null);
    const [record, setRecord] = React.useState<string | null>(null);
    /* which card has its delete confirmation open, if any */
    const [delId, setDelId] = React.useState('');
    const [who, setWho] = React.useState<'all' | 'free' | 'premium'>('all');
    const [week, setWeek] = React.useState<db.AdminStudent[]>([]);
    const [unread, setUnread] = React.useState<Record<string, number>>({});
    const real = useAllProgress();
    /* The premium flag and the code list are read again when this tab opens: a student can
       redeem a code from their own phone after the founder signed in, and a stale copy here
       would show "Grant premium" on someone who is already premium, with no Remove button. */
    React.useEffect(() => {
        if (!db.REMOTE) return;
        let gone = false;
        (async () => {
            const [students, fresh] = await Promise.all([db.adminStudents(), remote.pullCodes()]);
            if (gone) return;
            /* Names and emails come from the same call as the week's numbers. A profile with
               no name is shown by its email, so no row can be anonymous. */
            if (students && students.length) {
                setWeek(students);
                const mine = db.users();
                const merged = students.map((s) => {
                    const old = mine.find((x) => x.id === s.id);
                    return {
                        ...(old || { id: s.id, salt: '', hash: '', code: '', role: 'student' as const }),
                        id: s.id,
                        first: s.firstName || '',
                        family: s.familyName || '',
                        email: s.email || (old ? old.email : ''),
                        premium: s.premium,
                        premiumUntil: s.premiumUntil || undefined,
                        createdAt: s.createdAt,
                    };
                });
                mine.forEach((u) => { if (!merged.some((m) => m.id === u.id)) merged.push(u); });
                db.saveUsers(merged);
            }
            if (fresh.length) { db.saveCodes(fresh); setCodes(fresh); }
            setUnread(await db.unreadThreads());
            onChange();
        })();
        return () => { gone = true; };
    }, []);
    const us = db.users().filter((u) => u.role === 'student').sort((a, b) => b.createdAt - a.createdAt);
    const term = text.trim().toLowerCase();
    const searched = us.filter((u) => !term || `${u.first} ${u.family} ${u.email}`.toLowerCase().indexOf(term) !== -1);
    const shown = searched.filter((u) => (who === 'all' ? true : who === 'premium' ? u.premium : !u.premium));
    const [codes, setCodes] = React.useState(db.codes());
    const [made, setMade] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [revoking, setRevoking] = React.useState('');
    const [confirmCode, setConfirmCode] = React.useState('');
    const [msg, setMsg] = React.useState('');
    /* The code has to live in the database, or a student on another phone cannot redeem it:
       the database is what their account checks. Only the browser-only build keeps it local. */
    const makeCode = async () => {
        setMsg(''); setMade('');
        if (db.REMOTE) {
            setBusy(true);
            const code = await remote.makeCode();
            const fresh = await remote.pullCodes();
            db.saveCodes(fresh); setCodes(fresh);
            setBusy(false);
            if (!code) { setMsg('The code could not be made. Try again.'); return; }
            setMade(code);
            return;
        }
        const code = db.makeCode();
        const next = [{ code, createdAt: Date.now() }, ...codes];
        db.saveCodes(next); setCodes(next); setMade(code);
    };
    const lastSeen = (id: string) => { const v = db.visits().filter((x) => x.u === id).pop(); return v ? fmtDate(v.t) : 'no visits yet'; };
    if (record) return <StudentRecordView uid={record} onBack={() => setRecord(null)} onDeleted={() => { setRecord(null); onChange(); }} />;
    return <div>
        <ResetRequests onChange={onChange} />
        <div className="fn-card fn-codebox">
            <h2 className="fn-h3 fn-tight">Premium invitation codes</h2>
            <p className="fn-sub">Premium cannot be self-assigned. Make a code, send it to the student, and they redeem it on their account page. Or grant premium straight from a student's card below.</p>
            <button type="button" className="fn-btn fn-btn-sm" disabled={busy} onClick={makeCode}>{busy ? 'Making...' : 'Make a new code'}</button>
            {msg ? <p className="fn-error" role="alert">{msg}</p> : null}
            {made ? <div className="fn-made" role="status">
                <span>New code <strong className="fn-code">{made}</strong> made. Copy it and send it to the student.</span>
                <CopyButton text={made} label="Copy code" />
            </div> : null}
            {codes.length === 0 ? <p className="fn-tools-count">No codes yet. Tap "Make a new code" and one appears here.</p> : null}
            {codes.length ? <ul className="fn-recent fn-codes">{codes.slice(0, 8).map((c) => <li key={c.code}>
                <span className="fn-code">{c.code}</span>
                <span className="fn-codeside">
                    {c.usedBy
                        ? <button type="button" className="fn-linkbtn" onClick={() => setRecord(c.usedBy!)}>{(() => { const w = db.users().find((x) => x.id === c.usedBy); return w ? `${w.first} ${w.family} · ${w.email}` : c.usedBy; })()}</button>
                        : <span>{c.revoked ? 'revoked' : 'not used'}</span>}
                    {c.usedBy ? <span className="fn-tools-count">used {fmtDate(c.usedAt || 0)}</span> : null}
                    {c.revoked ? <span className="fn-tools-count">revoked</span>
                        : confirmCode === c.code
                            ? <React.Fragment>
                                <span className="fn-tools-count">Revoke {c.code}{c.usedBy ? ` and remove premium from ${(() => { const w = db.users().find((x) => x.id === c.usedBy); return w ? `${w.first} ${w.family}` : 'that student'; })()}` : ''}?{c.usedBy ? ' Their progress stays.' : ''}</span>
                                <button type="button" className="fn-btn fn-btn-sm" disabled={revoking === c.code} onClick={async () => {
                                    setRevoking(c.code);
                                    const done = await db.revokeCode(c.code);
                                    /* a used code also took the premium away from the student who redeemed it */
                                    if (done && c.usedBy) { db.patchUser(c.usedBy, { premium: false }); const fresh = db.REMOTE ? await remote.pullProfiles() : []; if (fresh.length) { const mine = db.users(); const merged = fresh.map((u) => { const old = mine.find((x) => x.id === u.id); return old && !u.email ? { ...u, email: old.email } : u; }); mine.forEach((u) => { if (!merged.some((m) => m.id === u.id)) merged.push(u); }); db.saveUsers(merged); } }
                                    setRevoking(''); setConfirmCode('');
                                    if (!done) setMsg('That code could not be revoked. Try again.'); else { setCodes(db.codes()); onChange(); }
                                }}>{revoking === c.code ? 'Revoking...' : 'Yes, revoke it'}</button>
                                <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => setConfirmCode('')}>Keep it</button>
                            </React.Fragment>
                            : <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => setConfirmCode(c.code)}>Revoke</button>}
                    <CopyButton text={c.code} />
                </span>
            </li>)}</ul> : null}
            <p className="fn-tools-count">{db.REMOTE ? 'The code is saved in the database, so the student can redeem it on their own phone.' : 'In this demo a code only works in the same browser it was made in. The database makes codes work on any phone.'}</p>
        </div>
        {/* everyone who has an account, and the people who looked without making one */}
        {(() => {
            const all = db.users().filter((u) => u.role === 'student' && !u.demo);
            const prem = all.filter((u) => u.premium).length;
            const freeN = all.length - prem;
            return <React.Fragment>
                <ul className="fn-recent fn-record">
                    <li><span>Accounts</span><span>{all.length}</span></li>
                    <li><span>Free</span><span>{freeN}</span></li>
                    <li><span>Premium</span><span>{prem}</span></li>
                    <li><span>Visited without an account</span><span>{real.ready ? `${real.data ? real.data.anonymous : 0} different visitors` : 'reading...'}</span></li>
                </ul>
                <div className="fn-tabs fn-who" role="tablist">
                    {([['all', 'All'], ['free', 'Free'], ['premium', 'Premium']] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={who === k} className={who === k ? 'is-on' : ''} onClick={() => setWho(k)}>{l}{k === 'all' ? ` (${all.length})` : k === 'free' ? ` (${freeN})` : ` (${prem})`}</button>)}
                </div>
            </React.Fragment>;
        })()}
        <div className="fn-tools"><input className="fn-input" type="search" placeholder="Search students by name or email" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search students" /><p className="fn-tools-count">{shown.length} student{shown.length === 1 ? '' : 's'}</p></div>
        {shown.length === 0 ? <div className="fn-empty"><p>{us.length === 0 ? 'No students yet. They appear here as soon as someone registers on the site.' : 'No student matches that.'}</p></div> : null}
        <div className="fn-grid">
            {shown.map((u) => {
                const st = studentStats(u.id);
                const live = real.per[u.id] || { answered: 0, right: 0, exams: 0, last: 0 };
                const liveAcc = live.answered ? Math.round((live.right / live.answered) * 100) : 0;
                return <div key={u.id} className="fn-subject fn-invite">
                    <div className="fn-card-meta"><span className="fn-chip">{u.premium ? 'Premium' : 'Free'}</span>{u.premium && u.premiumUntil ? <span className="fn-chip">until {fmtDate(u.premiumUntil)}</span> : null}{u.demo ? <span className="fn-chip fn-chip-demo">Demo</span> : null}</div>
                    <button type="button" className="fn-linkbtn fn-subject-name" onClick={() => setRecord(u.id)}>{[u.first, u.family].filter(Boolean).join(' ') || u.email || 'Student'}{unread[u.id] ? <span className="fn-unread">{unread[u.id] > 9 ? '9+' : unread[u.id]} waiting</span> : null}</button>
                    {(() => {
                        const w = week.find((x) => x.id === u.id);
                        if (!w) return null;
                        const pct = w.answered7 ? Math.round((w.correct7 / w.answered7) * 100) : 0;
                        return <p className="fn-subject-meta">{w.answered7 === 0 ? 'No quiz answers this week' : `${pct}% this week \u00b7 ${w.answered7} answered${w.answered7 < 10 ? ' \u00b7 needs ten for the board' : ''}`}</p>;
                    })()}
                    <p className="fn-subject-ar fn-wrapword">{u.email}</p>
                    <p className="fn-subject-meta">Joined {fmtDate(u.createdAt)} · last active {live.last ? fmtDate(live.last) : 'never'}</p>
                    <div className="fn-invitecard"><span className="fn-invitecard-l">Invitation card</span><span className="fn-code">{u.code}</span><CopyButton text={u.code} /></div>
                    <p className="fn-subject-meta">{!real.ready ? 'Reading their activity...' : live.answered === 0 && live.exams === 0 ? 'No activity yet' : `${live.answered} answered · ${liveAcc}% right · ${live.exams} exam${live.exams === 1 ? '' : 's'}`}{st.weakest && live.answered ? ` · weakest: ${st.weakest.t}` : ''}</p>
                    <div className="fn-subject-actions">
                        <PremiumControls u={u} codes={codes} setCodes={setCodes} onChange={onChange} />
                        <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={() => setOpen(open === u.id ? null : u.id)}>{open === u.id ? 'Hide chat' : 'Chat'}</button>
                        <button type="button" className="fn-btn fn-btn-sm fn-btn-danger" aria-label={`Delete ${u.first} ${u.family}`} onClick={() => setDelId(delId === u.id ? '' : u.id)}>{delId === u.id ? 'Cancel delete' : 'Delete'}</button>
                    </div>
                    {delId === u.id ? <div className="fn-deletebox">
                        <p className="fn-sub">This removes the account itself, and with it their answers, exams, certificates and the record of the pages they opened. Any invitation code they used becomes free again. There is no undo.</p>
                        <DeleteStudentConfirm uid={u.id} onDeleted={() => { setDelId(''); onChange(); }} onCancel={() => setDelId('')} />
                    </div> : null}
                    {open === u.id ? <div className="fn-invite-more">
                        {st.rows.length ? <ul className="fn-sw">{st.rows.map((r) => <li key={r.t}><div className="fn-sw-top"><span className="fn-sw-name">{r.t}</span><span className="fn-sw-n">{r.c} of {r.n}</span></div><Bar pct={r.pct} /></li>)}</ul> : <p className="fn-tools-count">No answers yet.</p>}
                        {st.p.e.length ? <ul className="fn-recent">{st.p.e.slice().reverse().map((e, i) => <li key={i}><span>{e.d} · {e.mode}</span><span>{e.c}/{e.n}</span></li>)}</ul> : null}
                        <StudentDesk u={u} onChange={onChange} />
                    </div> : null}
                </div>;
            })}
        </div>
    </div>;
}

type QForm = { id: string; t: string; newT: string; l: string; s: string; o: string[]; k: number; r: string; n: string[]; as: string; ao: string[]; ar: string };
const blankForm = (): QForm => ({ id: '', t: TOPICS[0].n, newT: '', l: 'medium', s: '', o: ['', '', '', ''], k: 0, r: '', n: ['', '', '', ''], as: '', ao: ['', '', '', ''], ar: '' });

function AdminQuestions({ startNew }: { startNew: number }) {
    const [text, setText] = React.useState(''); const [status, setStatus] = React.useState('all'); const [page, setPage] = React.useState(1);
    const [form, setForm] = React.useState<QForm | null>(null); const [err, setErr] = React.useState('');
    React.useEffect(() => { if (startNew) { setForm(blankForm()); window.scrollTo(0, 0); } }, [startNew]);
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
            <label className="fn-field"><span>Or choose the file</span><input className="fn-input" type="file" accept=".json,application/json,text/plain" onChange={(e) => {
                const file = e.target.files && e.target.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setBulk(String(reader.result || ''));
                reader.readAsText(file);
            }} /></label>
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
            {f.kind === 'file' ? <p className="fn-tools-count">This file stays on this device for now, so only you can play it. Students cannot see it yet.</p> : null}
            {err ? <p className="fn-error" role="alert">{err}</p> : null}
            <button type="button" className="fn-btn fn-btn-sm" disabled={!f.title.trim() || busy} onClick={add}>{busy ? 'Saving...' : 'Add video'}</button>
        </div>
        <ul className="fn-qlist">{list.map((v) => <li key={v.id} className="fn-qrow"><div className="fn-card-meta"><span className="fn-chip">{v.premium ? 'Premium' : 'Free'}</span><span className="fn-card-count">{v.kind === 'file' ? 'file' : 'link'}</span></div><p className="fn-qrow-s">{v.title}</p><button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={async () => { if (v.kind === 'file') await db.delFile(v.id); db.saveVideos(list.filter((x) => x.id !== v.id)); onChange(); }}>Delete</button></li>)}</ul>
    </div>;
}


export default AdminGate;

function AdminFiles({ onChange }: { onChange: () => void }) {
    const [f, setF] = React.useState({ title: '', desc: '', subject: TOPICS[0].n, video: '' });
    const [file, setFile] = React.useState<File | null>(null); const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState('');
    const added = db.addedPdfs();
    const add = async () => {
        setErr('');
        if (!file) { setErr('Choose the PDF file.'); return; }
        setBusy(true);
        const id = db.rid('pdf');
        try { await db.putFile(id, file); } catch (_e) { setBusy(false); setErr('This browser could not store that file.'); return; }
        db.saveAddedPdfs([{ id, title: f.title.trim(), desc: f.desc.trim(), subject: f.subject, video: f.video.trim(), fileName: file.name, t: Date.now() }, ...added]);
        setBusy(false); setF({ title: '', desc: '', subject: TOPICS[0].n, video: '' }); setFile(null); onChange();
    };
    return <div>
        <div className="fn-card fn-qform">
            <h2 className="fn-h3 fn-tight">Add a PDF for the Files page</h2>
            <p className="fn-sub">These files are free for everyone, including visitors without an account. They sit under the subject you pick, with the video they belong to.</p>
            <label className="fn-field"><span>Title</span><input className="fn-input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
            <label className="fn-field"><span>One-line description</span><textarea className="fn-input fn-ta" rows={2} value={f.desc} onChange={(e) => setF({ ...f, desc: e.target.value })} /></label>
            <label className="fn-field"><span>Subject</span><select className="fn-select" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })}>{TOPICS.map((t) => <option key={t.n} value={t.n}>{t.n}</option>)}</select></label>
            <label className="fn-field"><span>Video it goes with</span><input className="fn-input" value={f.video} onChange={(e) => setF({ ...f, video: e.target.value })} placeholder="Cardiac nursing walkthrough" /></label>
            <label className="fn-field"><span>PDF file</span><input className="fn-input" type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files && e.target.files[0] ? e.target.files[0] : null)} /></label>
            {err ? <p className="fn-error" role="alert">{err}</p> : null}
            <button type="button" className="fn-btn fn-btn-sm" disabled={!f.title.trim() || busy} onClick={add}>{busy ? 'Saving...' : 'Add the file'}</button>
            <p className="fn-tools-count">An uploaded file stays in this browser for now, so students cannot open it yet.</p>
        </div>
        <h2 className="fn-h3">Files on the site</h2>
        {db.allPdfs().length === 0 ? <p className="fn-sub">No files yet. Add one above and it shows on the Files page.</p> : null}
        <ul className="fn-qlist">
            {db.allPdfs().map((x) => <li key={x.id} className="fn-qrow">
                <div className="fn-card-meta"><span className="fn-chip">{x.subject}</span><span className="fn-card-count">{x.path ? 'ships with the site' : 'uploaded here'}</span></div>
                <p className="fn-qrow-s">{x.title}</p>
                {x.path ? null : <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={async () => { await db.delFile(x.id); db.saveAddedPdfs(added.filter((y) => y.id !== x.id)); onChange(); }}>Delete</button>}
            </li>)}
        </ul>
    </div>;
}
