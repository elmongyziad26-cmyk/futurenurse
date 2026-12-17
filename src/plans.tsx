import React from 'react';
import { Link, useNavigate } from './files';
import * as db from './db';
import { Q, TOPICS } from './data';
import { FCOUNT } from './fundamentals';
import { useAuth, usePremium, EMAIL_RE, Head, Shell, SiteFooter } from './common';
import { ADMIN_ROLE } from './flags';

/* ── the price ──────────────────────────────────────────
   Ziad's numbers, agreed on 17 December 2026: 100 Egyptian pounds a month, 800 a year.
   This is the only place the site states a price. Change the numbers here and the cards,
   the yearly saving and the wording all follow. */
export const PRICE = { currency: 'EGP', free: '0', month: '100', year: '800' };

/* ── what the two plans actually are ────────────────────── */
export const FREE_PER_SUBJECT = 6;

const free = new Set<string>();
TOPICS.forEach((t) => { Q.filter((q) => q.t === t.n).slice(0, FREE_PER_SUBJECT).forEach((q) => { free.add(q.i); }); });
export const FREE_IDS = free;
export const FREE_COUNT = free.size;
export const FREE_EXAM_SIZE = 10;

/* the table Ziad reads and can change: one line per item, exactly what each card lists */
export const TIER_FREE: string[] = [
    `${FCOUNT()} fundamentals questions`,
    'The daily question',
    'The dictionary, with Arabic meanings',
    'The files reader: every topic PDF',
    'Your own quiz saved as a PDF',
];
export const TIER_PREMIUM: string[] = [
    'The specialties bank',
    'Exams and a certificate',
    'Flashcards',
    'Videos',
    'Mistakes',
    'Leaderboard',
    'Saved questions',
    'Library PDF download',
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

/* ── the plan screen ───────────────────────────────────── */
/* The one dark page on the site: navy ground, gold accents, three cards. That is the look
   Ziad pointed at for this screen, and every rule for it is scoped under .fn-plan-page,
   so no other screen changes.

   Nothing here can be bought: there is no checkout and no card anywhere in the app. A code
   from the founder turns premium on, and that is the only action the cards offer. */

function Tick() {
    return <svg className="fn-plan-tick" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
        <path d="M2.4 7.3 5.6 10.5 11.6 3.9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>;
}

function Price({ amount, period, note }: { amount: string; period: string; note?: string }) {
    return <React.Fragment>
        <p className="fn-plan-price"><span className="fn-plan-amount">{amount}</span><span className="fn-plan-cur">{PRICE.currency}</span></p>
        <p className="fn-plan-per">{period}</p>
        {note ? <p className="fn-plan-save">{note}</p> : null}
    </React.Fragment>;
}

/* The yearly saving, worked out from the two prices so it cannot drift away from them. */
function yearlySaving() {
    const month = Number(PRICE.month); const year = Number(PRICE.year);
    if (!month || !year) return '';
    const pct = Math.round((1 - year / (month * 12)) * 100);
    const months = Math.round(year / month);
    return `Saves ${pct}%: ${months} months' price for twelve`;
}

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
    const unlock = () => {
        const el = document.getElementById('fn-unlock');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    return <Shell>
        <main className="fn-main fn-plan-page">
            <div className="fn-plan-inner">
                <p className="fn-plan-eyebrow">Premium</p>
                <h1 className="fn-plan-title">Two plans. One goal.</h1>
                <p className="fn-plan-lede">The free area stays free. Premium opens the whole bank, every video and every exam. Prices are in Egyptian pounds, and payment is not open yet: a code from the founder turns premium on.</p>

                <div className="fn-plan-grid">
                    <article className="fn-plan-card">
                        <h2 className="fn-plan-name">Free</h2>
                        <p className="fn-plan-tag">What every visitor gets.</p>
                        <Price amount={PRICE.free} period="forever, no card needed" />
                        <ul className="fn-plan-feats">
                            {TIER_FREE.map((f) => <li key={f}><Tick />{f}</li>)}
                        </ul>
                        <Link className="fn-plan-btn fn-plan-btn-gold" to="/">Keep using Free</Link>
                    </article>

                    <article className="fn-plan-card fn-plan-card-mid">
                        <p className="fn-plan-flag">Most popular</p>
                        <h2 className="fn-plan-name">Monthly</h2>
                        <p className="fn-plan-tag">The whole site, paid monthly.</p>
                        <Price amount={PRICE.month} period="a month" />
                        <ul className="fn-plan-feats">
                            {TIER_PREMIUM.map((f) => <li key={f}><Tick />{f}</li>)}
                        </ul>
                        <button type="button" className="fn-plan-btn fn-plan-btn-gold" onClick={unlock}>Unlock with a code</button>
                    </article>

                    <article className="fn-plan-card">
                        <h2 className="fn-plan-name">Yearly</h2>
                        <p className="fn-plan-tag">The same, paid once a year.</p>
                        <Price amount={PRICE.year} period="a year" note={yearlySaving()} />
                        <ul className="fn-plan-feats">
                            {TIER_PREMIUM.map((f) => <li key={f}><Tick />{f}</li>)}
                        </ul>
                        <button type="button" className="fn-plan-btn fn-plan-btn-gold" onClick={unlock}>Unlock with a code</button>
                    </article>
                </div>

                <div className="fn-plan-extra">
                    <section className="fn-plan-panel" id="fn-unlock">
                        <h2 className="fn-plan-h2">Have an invitation code?</h2>
                        <p className="fn-plan-line">Payment is not open yet. A code from the founder turns premium on today.</p>
                        <label className="fn-plan-field"><span>Invitation code</span><input className="fn-plan-input" value={code} placeholder="FN-XXXX-XXXX" onChange={(e) => setCode(e.target.value)} /></label>
                        <button type="button" className="fn-plan-btn fn-plan-btn-gold fn-plan-btn-sm" disabled={!code.trim()} onClick={redeem}>Unlock</button>
                        {msg ? <p className={bad ? 'fn-plan-err' : 'fn-plan-ok'} role="status">{msg}</p> : null}
                    </section>
                    <section className="fn-plan-panel">
                        <h2 className="fn-plan-h2">Ask for premium</h2>
                        {asked ? <p className="fn-plan-line">Your request is with the founder. You will get a code by email.</p>
                            : <React.Fragment>
                                <p className="fn-plan-line">No code yet? Send a request and the founder will email you one.</p>
                                <label className="fn-plan-field"><span>Email</span><input className="fn-plan-input" type="email" autoComplete="email" value={ask.email} onChange={(e) => setAsk({ ...ask, email: e.target.value })} /></label>
                                <label className="fn-plan-field"><span>A note (optional)</span><input className="fn-plan-input" maxLength={120} placeholder="One line, if it helps" value={ask.note} onChange={(e) => setAsk({ ...ask, note: e.target.value })} /></label>
                                {askErr ? <p className="fn-plan-err" role="alert">{askErr}</p> : null}
                                <button type="button" className="fn-plan-btn fn-plan-btn-line fn-plan-btn-sm" disabled={asking} onClick={askForPremium}>{asking ? 'Sending...' : 'Ask for premium'}</button>
                            </React.Fragment>}
                    </section>
                </div>

                <p className="fn-plan-foot">Nothing to buy yet: there is no checkout and no card on this site. Premium is switched on with a code from the founder until payment opens.</p>
            </div>
        </main>
    </Shell>;
}
