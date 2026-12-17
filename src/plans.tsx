import React from 'react';
import { Link, useNavigate } from './files';
import * as db from './db';
import { Q, TOPICS } from './data';
import { FCOUNT } from './fundamentals';
import { useAuth, usePremium, EMAIL_RE, Head, Shell, SiteFooter } from './common';
import { ADMIN_ROLE } from './flags';

/* ── the price ──────────────────────────────────────────
   Ziad's proposal, pending his approval. Change the numbers here and nowhere else:
   this is the only place the site states a price. */
export const PREMIUM_PRICE = { month: 5, year: 35, currency: 'USD' };

/* ── what the two plans actually are ────────────────────── */
export const FREE_PER_SUBJECT = 6;

const free = new Set<string>();
TOPICS.forEach((t) => { Q.filter((q) => q.t === t.n).slice(0, FREE_PER_SUBJECT).forEach((q) => { free.add(q.i); }); });
export const FREE_IDS = free;
export const FREE_COUNT = free.size;
export const FREE_EXAM_SIZE = 10;

/* the table Ziad reads and can change: one line per item */
export const TIER_FREE: string[] = [
    `${FCOUNT()} fundamentals questions, all free`,
    `${FREE_PER_SUBJECT} questions in each of the ${TOPICS.length} subjects, to try them`,
    'Every answer explained, with the Arabic explanation',
    'The medical dictionary, all 310 terms',
    'The daily question',
    'Flashcards for the free questions',
    `One ${FREE_EXAM_SIZE}-question exam a day, untimed`,
    'Progress for the subjects you have practised',
];
export const TIER_PREMIUM: string[] = [
    `All ${Q.length} questions in the ${TOPICS.length} subjects, and every new batch`,
    'Flashcards for every question',
    'Unlimited exams, 10 to 50 questions, timed or untimed',
    'A certificate to print after any exam',
    'All videos, including the premium lessons',
    'Premium notes and announcements',
    'Progress for every subject, weakest first',
];

/* usePremium lives in common.tsx now, so the shell can pick a menu without a circular import. */
export { usePremium };

export function PlanChip() {
    const premium = usePremium();
    const { user } = useAuth();
    if (!user || premium) return null;
    return <div className="fn-planbar" role="note">
        <span><strong>Free plan</strong> · specialties locked</span>
        <Link className="fn-btn fn-btn-sm" to="/plan">See premium</Link>
    </div>;
}

/* ── the front door: registration, and sign in for people who already have an account ── */
export function Landing() {
    const auth = useAuth(); const nav = useNavigate();
    const [mode, setMode] = React.useState<'up' | 'in' | 'forgot'>('up');
    const [sent, setSent] = React.useState(false);
    const [f, setF] = React.useState({ first: '', family: '', email: '', pw: '', pw2: '' });
    const [err, setErr] = React.useState(''); const [busy, setBusy] = React.useState(false);
    const set = (k: string, v: string) => setF({ ...f, [k]: v });
    const submit = async (e: React.FormEvent) => {
        e.preventDefault(); setErr('');
        if (mode === 'forgot') {
            if (!EMAIL_RE.test(f.email.trim())) { setErr('Enter the email address you signed up with.'); return; }
            setBusy(true);
            const r = await auth.requestReset(f.email);
            setBusy(false);
            if (r) setErr(r); else setSent(true);
            return;
        }
        if (mode === 'up' && f.pw !== f.pw2) { setErr('The two passwords do not match.'); return; }
        setBusy(true);
        const r = mode === 'up' ? await auth.register(f.first, f.family, f.email, f.pw) : await auth.login(f.email, f.pw);
        setBusy(false);
        if (r) setErr(r); else nav(mode === 'up' ? '/start' : '/');
    };
    return <React.Fragment>
        <header className="fn-bar"><div className="fn-bar-inner">
            <span className="fn-brand"><span className="fn-brand-name">Future Nurse</span></span>
        </div></header>
        <main className="fn-land">
            <div className="fn-land-inner">
                <h1 className="fn-land-title">Master Nursing.<br />Pass Every Exam.</h1>
                <p className="fn-land-line">{FCOUNT()} fundamentals questions. Free.</p>
                {mode === 'forgot' && sent ? <React.Fragment>
                    <p className="fn-land-line">Ask the founder and he will set a new password for you.</p>
                    <button type="button" className="fn-land-alt" onClick={() => { setMode('in'); setSent(false); setErr(''); }}>Back to sign in</button>
                </React.Fragment> : <form className="fn-form fn-land-form" onSubmit={submit}>
                    {mode === 'up' ? <div className="fn-form-row">
                        <label className="fn-field"><span>First name</span><input className="fn-input" autoComplete="given-name" value={f.first} onChange={(e) => set('first', e.target.value)} required /></label>
                        <label className="fn-field"><span>Family name</span><input className="fn-input" autoComplete="family-name" value={f.family} onChange={(e) => set('family', e.target.value)} required /></label>
                    </div> : null}
                    <label className="fn-field"><span>Email</span><input className="fn-input" type="email" autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} required /></label>
                    {mode === 'forgot' ? null : <label className="fn-field"><span>Password</span><input className="fn-input" type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={f.pw} onChange={(e) => set('pw', e.target.value)} required /></label>}
                    {mode === 'up' ? <label className="fn-field"><span>Repeat password</span><input className="fn-input" type="password" autoComplete="new-password" value={f.pw2} onChange={(e) => set('pw2', e.target.value)} required /></label> : null}
                    {err ? <p className="fn-error" role="alert">{err}</p> : null}
                    <button type="submit" className="fn-btn fn-land-cta" disabled={busy}>{busy ? 'One moment...' : mode === 'up' ? 'Create account' : mode === 'forgot' ? 'Send the reset link' : 'Sign in'}</button>
                    {mode === 'up' ? <p className="fn-land-note">Your account is saved. Sign in with your email and password on any device.</p> : null}
                    {mode === 'in' ? <p className="fn-land-note">Forgotten your password? Ask the founder and he will reset it for you.</p> : null}
                </form>}
                {mode === 'forgot' ? null : <button type="button" className="fn-land-alt" onClick={() => { setMode(mode === 'up' ? 'in' : 'up'); setErr(''); }}>{mode === 'up' ? 'I already have an account' : 'Create an account instead'}</button>}
                <p className="fn-land-files"><Link to="/files">Files from the videos</Link></p>
            </div>
        </main>
        <SiteFooter />
    </React.Fragment>;
}

/* ── the plan screen: free now, premium with a code ─────── */
/* The premium page. Premium is announced as coming soon: nothing here can be bought,
   there is no checkout and no payment route anywhere in the app. A student who already
   has a code from Ziad can redeem it here. */
export function PlanPage() {
    const auth = useAuth(); const nav = useNavigate();
    const { user } = auth;
    const [code, setCode] = React.useState(''); const [msg, setMsg] = React.useState(''); const [bad, setBad] = React.useState(false);
    const [ask, setAsk] = React.useState({ email: user ? user.email : '', note: '' });
    const [askErr, setAskErr] = React.useState(''); const [asking, setAsking] = React.useState(false);
    const premium = usePremium();
    if (!user) return <Landing />;
    /* A request already sent: the page says where it stands and nothing more. */
    const asked = db.myRequest(user.id);
    const askForPremium = async () => {
        setAskErr('');
        if (!EMAIL_RE.test(ask.email.trim())) { setAskErr('Enter the email address the code should go to.'); return; }
        setAsking(true);
        const err = await db.askForPremium(user.id, ask.email, ask.note);
        setAsking(false);
        if (err) setAskErr(err);
        else setAsk({ ...ask, note: '' });
    };
    const redeem = async () => {
        const r = await auth.redeem(code);
        if (r === 'ok') { setBad(false); setMsg('Premium is on.'); window.setTimeout(() => nav('/'), 700); }
        else { setBad(true); setMsg(r === 'used' ? 'That code was already used.' : 'That code is not valid.'); }
    };
    if (premium) return <Shell>
        <main className="fn-main"><Head eyebrow="Premium" title="Premium is on" sub="Everything is open on this account." /><div className="fn-main-inner fn-narrow">
            <div className="fn-actions"><Link className="fn-btn" to="/">Back to the app</Link></div>
        </div></main>
    </Shell>;
    return <Shell>
        <main className="fn-main"><Head eyebrow="Premium" title="Premium is coming soon" sub="The free area stays free. Premium opens the rest when it launches." /><div className="fn-main-inner fn-narrow">
            <div className="fn-card">
                <h2 className="fn-h3 fn-tight">What premium opens</h2>
                <ul className="fn-plan-list">
                    <li>Every specialty</li>
                    <li>The full question bank beyond fundamentals</li>
                    <li>Unlimited exams, timed or untimed</li>
                    <li>A certificate to print after any exam</li>
                    <li>The videos</li>
                    <li>Mistakes and the leaderboard</li>
                </ul>
            </div>
            <div className="fn-card fn-pricecard">
                <p className="fn-price-line"><strong>{PREMIUM_PRICE.month} {PREMIUM_PRICE.currency} a month</strong>, or {PREMIUM_PRICE.year} {PREMIUM_PRICE.currency} a year.</p>
                <p className="fn-sub">Nothing to buy yet. When it opens, an invitation code unlocks it.</p>
            </div>
            <div className="fn-card">
                <h2 className="fn-h3 fn-tight">Ask for premium</h2>
                {asked ? <p className="fn-sub">Your request is with the founder. You will get a code by email.</p>
                    : <React.Fragment>
                        <p className="fn-sub">Send a request and the founder will email you a code.</p>
                        <label className="fn-field"><span>Email</span><input className="fn-input" type="email" autoComplete="email" value={ask.email} onChange={(e) => setAsk({ ...ask, email: e.target.value })} /></label>
                        <label className="fn-field"><span>A note (optional)</span><input className="fn-input" maxLength={120} placeholder="One line, if it helps" value={ask.note} onChange={(e) => setAsk({ ...ask, note: e.target.value })} /></label>
                        {askErr ? <p className="fn-error" role="alert">{askErr}</p> : null}
                        <button type="button" className="fn-btn fn-btn-line" disabled={asking} onClick={askForPremium}>{asking ? 'Sending...' : 'Ask for premium'}</button>
                    </React.Fragment>}
            </div>
            <div className="fn-card">
                <h2 className="fn-h3 fn-tight">Have an invitation code?</h2>
                <label className="fn-field"><span>Invitation code</span><input className="fn-input" value={code} placeholder="FN-XXXX-XXXX" onChange={(e) => setCode(e.target.value)} /></label>
                <button type="button" className="fn-btn" disabled={!code.trim()} onClick={redeem}>Unlock</button>
                {msg ? <p className={bad ? 'fn-error' : 'fn-tools-count'} role="status">{msg}</p> : null}
            </div>
            <div className="fn-actions"><Link className="fn-btn fn-btn-line" to="/">Continue with the free area</Link></div>
        </div></main>
    </Shell>;
}
