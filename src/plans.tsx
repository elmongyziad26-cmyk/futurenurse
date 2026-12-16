import React from 'react';
import { Link, useNavigate } from './files';
import * as db from './db';
import { Q, TOPICS } from './data';
import { useAuth, Head, Shell } from './common';
import { ADMIN_ROLE } from './flags';

/* ── what the two plans actually are ────────────────────── */
export const FREE_PER_SUBJECT = 6;

const free = new Set<string>();
TOPICS.forEach((t) => { Q.filter((q) => q.t === t.n).slice(0, FREE_PER_SUBJECT).forEach((q) => { free.add(q.i); }); });
export const FREE_IDS = free;
export const FREE_COUNT = free.size;
export const FREE_EXAM_SIZE = 10;

/* the table Ziad reads and can change: one line per item */
export const TIER_FREE: string[] = [
    `${FREE_COUNT} practice questions, ${FREE_PER_SUBJECT} in each of the ${TOPICS.length} subjects`,
    'Every answer explained, with the Arabic explanation',
    'The medical dictionary, all 310 terms',
    'The daily question',
    'Flashcards for the free questions',
    `One ${FREE_EXAM_SIZE}-question exam a day, untimed`,
    'Progress for the subjects you have practised',
];
export const TIER_PREMIUM: string[] = [
    `All ${Q.length} questions now, and every new batch`,
    'Flashcards for every question',
    'Unlimited exams, 10 to 50 questions, timed or untimed',
    'A certificate to print after any exam',
    'All videos, including the premium lessons',
    'Premium notes and announcements',
    'Progress for every subject, weakest first',
];

export function usePremium() {
    const { user } = useAuth();
    return !!user && (user.premium || user.role === ADMIN_ROLE);
}

export function PlanChip() {
    const premium = usePremium();
    const { user } = useAuth();
    if (!user || premium) return null;
    return <div className="fn-planbar" role="note">
        <span><strong>Free plan</strong> · {FREE_COUNT} of {Q.length} questions</span>
        <Link className="fn-btn fn-btn-sm" to="/plan">See premium</Link>
    </div>;
}

/* ── the front door: registration, and sign in for people who already have an account ── */
export function Landing() {
    const auth = useAuth(); const nav = useNavigate();
    const [mode, setMode] = React.useState<'up' | 'in'>('up');
    const [f, setF] = React.useState({ first: '', family: '', email: '', pw: '', pw2: '' });
    const [err, setErr] = React.useState(''); const [busy, setBusy] = React.useState(false);
    const set = (k: string, v: string) => setF({ ...f, [k]: v });
    const submit = async (e: React.FormEvent) => {
        e.preventDefault(); setErr('');
        if (mode === 'up' && f.pw !== f.pw2) { setErr('The two passwords do not match.'); return; }
        setBusy(true);
        const r = mode === 'up' ? await auth.register(f.first, f.family, f.email, f.pw) : await auth.login(f.email, f.pw);
        setBusy(false);
        if (r) setErr(r); else nav(mode === 'up' ? '/start' : '/');
    };
    return <React.Fragment>
        <header className="fn-bar"><div className="fn-bar-inner">
            <span className="fn-brand"><span className="fn-brand-name">Future Nurse</span><span className="fn-brand-sub">Nursing exam prep</span></span>
        </div></header>
        <main className="fn-landing">
            <div className="fn-landing-inner">
                <div className="fn-landing-copy">
                    <p className="fn-label">Nursing exam prep</p>
                    <h1 className="fn-h1">Master Nursing.<br />Pass Every Exam.</h1>
                    <p className="fn-sub">{FREE_COUNT} questions free across {TOPICS.length} subjects, {Q.length} with premium. Every option explained, with an Arabic explanation under each question.</p>
                    <ul className="fn-landing-list">
                        <li>Practice questions with the reason for every option</li>
                        <li>Flashcards and a medical dictionary</li>
                        <li>Practice exams with your strong and weak subjects</li>
                    </ul>
                </div>
                <form className="fn-form fn-landing-form" onSubmit={submit}>
                    <div className="fn-seg fn-seg-wide" role="group" aria-label="Create an account or sign in">
                        <button type="button" className={mode === 'up' ? 'is-on' : ''} onClick={() => { setMode('up'); setErr(''); }}>Create account</button>
                        <button type="button" className={mode === 'in' ? 'is-on' : ''} onClick={() => { setMode('in'); setErr(''); }}>Sign in</button>
                    </div>
                    {mode === 'up' ? <div className="fn-form-row">
                        <label className="fn-field"><span>First name</span><input className="fn-input" autoComplete="given-name" value={f.first} onChange={(e) => set('first', e.target.value)} required /></label>
                        <label className="fn-field"><span>Family name</span><input className="fn-input" autoComplete="family-name" value={f.family} onChange={(e) => set('family', e.target.value)} required /></label>
                    </div> : null}
                    <label className="fn-field"><span>Email</span><input className="fn-input" type="email" autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} required /></label>
                    <label className="fn-field"><span>Password{mode === 'up' ? ' (8 or more characters)' : ''}</span><input className="fn-input" type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={f.pw} onChange={(e) => set('pw', e.target.value)} required /></label>
                    {mode === 'up' ? <label className="fn-field"><span>Repeat the password</span><input className="fn-input" type="password" autoComplete="new-password" value={f.pw2} onChange={(e) => set('pw2', e.target.value)} required /></label> : null}
                    {err ? <p className="fn-error" role="alert">{err}</p> : null}
                    <button type="submit" className="fn-btn" disabled={busy}>{busy ? 'One moment...' : mode === 'up' ? 'Create my account' : 'Sign in'}</button>
                    <p className="fn-tools-count">{mode === 'up' ? 'You choose free or premium on the next screen. Premium comes with an invitation code from the founder.' : 'New here? Choose Create account above.'}</p>
                    <p className="fn-tools-count"><Link to="/files">Free files from the videos, no account needed</Link></p>
                </form>
            </div>
        </main>
    </React.Fragment>;
}

/* ── the plan screen: free now, premium with a code ─────── */
export function PlanPage() {
    const auth = useAuth(); const nav = useNavigate();
    const { user } = auth;
    const [code, setCode] = React.useState(''); const [msg, setMsg] = React.useState(''); const [bad, setBad] = React.useState(false);
    const premium = usePremium();
    if (!user) return <Landing />;
    const redeem = () => {
        const r = auth.redeem(code);
        if (r === 'ok') { setBad(false); setMsg('Premium is on. Everything is open.'); window.setTimeout(() => nav('/'), 700); }
        else { setBad(true); setMsg(r === 'used' ? 'That code was already used.' : 'That code is not valid.'); }
    };
    return <Shell>
        <main className="fn-main"><Head eyebrow="Choose your plan" title={premium ? 'You are on premium' : 'Free or premium'} sub={premium ? 'Everything is open to you.' : 'Start free now. Premium is given by the founder with an invitation code.'} /><div className="fn-main-inner">
            <div className="fn-plans">
                <section className="fn-plan">
                    <p className="fn-plan-name">Free</p>
                    <p className="fn-plan-price">0 EGP</p>
                    <ul className="fn-plan-list">{TIER_FREE.map((x) => <li key={x}>{x}</li>)}</ul>
                    <button type="button" className="fn-btn fn-btn-line" onClick={() => nav('/')}>{premium ? 'Back to the app' : 'Continue with free'}</button>
                </section>
                <section className="fn-plan fn-plan-pro">
                    <p className="fn-plan-name">Premium</p>
                    <p className="fn-plan-price">Invitation only</p>
                    <ul className="fn-plan-list">{TIER_PREMIUM.map((x) => <li key={x}>{x}</li>)}</ul>
                    {premium ? <p className="fn-tools-count">Premium is on for your account.</p> : <React.Fragment>
                        <label className="fn-field"><span>Invitation code</span><input className="fn-input" value={code} placeholder="FN-XXXX-XXXX" onChange={(e) => setCode(e.target.value)} /></label>
                        <button type="button" className="fn-btn" disabled={!code.trim()} onClick={redeem}>Redeem the code</button>
                    </React.Fragment>}
                    {msg ? <p className={bad ? 'fn-error' : 'fn-tools-count'} role="status">{msg}</p> : null}
                    <p className="fn-tools-count">Premium cannot be bought on the site yet. The founder sends the code.</p>
                </section>
            </div>
        </div></main>
    </Shell>;
}
