import React from 'react';
import { Link, useNavigate } from './files';
import * as db from './db';
import { Q, TOPICS } from './data';
import { FCOUNT } from './fundamentals';
import { useAuth, usePremium, EMAIL_RE, Shell, SiteFooter } from './common';
import { ADMIN_ROLE } from './flags';

/* ── the price ──────────────────────────────────────────
   Ziad's numbers, agreed on 17 December 2026, with the dollar as the base price: 2 USD a
   month, 15 USD a year. Anyone paying locally by Vodafone Cash or InstaPay pays the
   Egyptian equivalent, 100 and 800 pounds. This is the only place the site states a
   price: change the numbers here and the cards, the yearly saving and the payment rows
   all follow. */
export const PRICE = { currency: 'USD', free: '0', month: '2', year: '15', egpMonth: '100', egpYear: '800' };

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
/* What the free plan does not open, listed crossed on its card. */
export const TIER_FREE_LOCKED: string[] = [
    'The specialties bank',
    'Exams and a certificate',
    'Flashcards',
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

function Cross() {
    return <svg className="fn-plan-tick" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
        <path d="M3.4 3.4 10.6 10.6M10.6 3.4 3.6 10.6" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    </svg>;
}

function Price({ amount, period, note, local, cur }: { amount: string; period: string; note?: string; local?: string; cur?: string }) {
    return <React.Fragment>
        <p className="fn-plan-price"><span className="fn-plan-amount">{amount}</span>{cur ? <span className="fn-plan-cur">{cur}</span> : null}</p>
        <p className="fn-plan-per">{period}</p>
        {note ? <p className="fn-plan-save">{note}</p> : null}
        {local ? <p className="fn-plan-local">{local}</p> : null}
    </React.Fragment>;
}

/* The yearly saving, worked out from the two prices so it cannot drift away from them. */
function yearlySaving() {
    const month = Number(PRICE.month); const year = Number(PRICE.year);
    if (!month || !year) return '';
    const pct = Math.round((1 - year / (month * 12)) * 100);
    return `Saves ${pct}%: twelve months would be ${month * 12} ${PRICE.currency}`;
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
    const unlock = () => {
        const el = document.getElementById('fn-unlock');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    return <Shell>
        <main className="fn-main fn-plan-page">
            <div className="fn-plan-inner">
                <p className="fn-plan-eyebrow">Premium</p>
                <h1 className="fn-plan-title">Two plans. One goal.</h1>
                <p className="fn-plan-lede">The free area stays free. Premium opens the whole bank, every video and every exam.</p>
                {premium ? <p className="fn-plan-on">Premium is on for this account.</p> : null}

                <div className="fn-plan-grid">
                    <article className="fn-plan-card">
                        <h2 className="fn-plan-name">Free</h2>
                        <p className="fn-plan-tag">What every visitor gets.</p>
                        <Price amount={PRICE.free} period="forever, no card needed" />
                        <ul className="fn-plan-feats">
                            {TIER_FREE.map((f) => <li key={f}><Tick />{f}</li>)}
                            {TIER_FREE_LOCKED.map((f) => <li key={f} className="fn-plan-off"><Cross />{f}</li>)}
                        </ul>
                        <Link className="fn-plan-btn fn-plan-btn-gold" to="/">Keep using Free</Link>
                    </article>

                    <article className="fn-plan-card fn-plan-card-mid">
                        <p className="fn-plan-flag">POPULAR</p>
                        <h2 className="fn-plan-name">Premium</h2>
                        <p className="fn-plan-tag">The whole site, paid monthly.</p>
                        <Price amount={PRICE.month} cur={PRICE.currency} period="a month" local={`or ${PRICE.egpMonth} EGP a month by Vodafone Cash or InstaPay`} />
                        <ul className="fn-plan-feats">
                            {TIER_PREMIUM.map((f) => <li key={f}><Tick />{f}</li>)}
                        </ul>
                        <button type="button" className="fn-plan-btn fn-plan-btn-gold" onClick={unlock}>Unlock with a code</button>
                    </article>

                    <article className="fn-plan-card">
                        <h2 className="fn-plan-name">Premium yearly</h2>
                        <p className="fn-plan-tag">The same, paid once a year.</p>
                        <Price amount={PRICE.year} cur={PRICE.currency} period="a year" note={yearlySaving()} local={`or ${PRICE.egpYear} EGP a year by Vodafone Cash or InstaPay`} />
                        <ul className="fn-plan-feats">
                            {TIER_PREMIUM.map((f) => <li key={f}><Tick />{f}</li>)}
                        </ul>
                        <button type="button" className="fn-plan-btn fn-plan-btn-gold" onClick={unlock}>Unlock with a code</button>
                    </article>
                </div>

                <p className="fn-plan-note-line">Prices are the platform's own, in dollars, with the Egyptian equivalent shown for anyone paying locally.</p>

                <PaymentBlock />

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

            </div>
        </main>
    </Shell>;
}

/* ── paying by hand, until a card route exists ───────────
   Two currencies: Egyptian students pay in pounds on the wallet or InstaPay, anyone
   outside Egypt pays in dollars by PayPal. The addresses stay folded away until the row
   is tapped, so nothing is printed openly on the page, and each row carries the receipt
   buttons for its own currency so nobody sends the wrong amount. Nothing here charges
   anybody. */
const PAY = {
    wallet: '01010847593',
    instapay: '01010847593',
    paypal: 'https://paypal.me/ziadelmongy',
    whatsapp: '201010847593',
    egp: { month: '100', year: '800' },
    usd: { month: '2', year: '15' },
};

const WAYS: { id: string; name: string; value: string; cur: 'EGP' | 'USD'; month: string; year: string; hint: string }[] = [
    { id: 'cash', name: 'Vodafone Cash', value: PAY.wallet, cur: 'EGP', month: PAY.egp.month, year: PAY.egp.year, hint: 'Send the amount from your Vodafone Cash wallet to this number.' },
    { id: 'insta', name: 'InstaPay', value: PAY.instapay, cur: 'EGP', month: PAY.egp.month, year: PAY.egp.year, hint: 'Send the amount through InstaPay to this number.' },
    { id: 'paypal', name: 'PayPal', value: PAY.paypal, cur: 'USD', month: PAY.usd.month, year: PAY.usd.year, hint: 'Paying from outside Egypt: open the link and send the dollar amount for the plan you want.' },
];

function PaymentBlock() {
    const [open, setOpen] = React.useState('');
    const [copied, setCopied] = React.useState('');
    const copy = async (id: string, value: string) => {
        try { await navigator.clipboard.writeText(value); setCopied(id); window.setTimeout(() => setCopied(''), 2000); }
        catch (_e) { setCopied(''); }
    };
    const wa = (what: string, amount: string, cur: string, how: string) =>
        `https://wa.me/${PAY.whatsapp}?text=${encodeURIComponent(`Hello, I paid ${amount} ${cur} for ${what} of Premium, by ${how}. My account email is: `)}`;
    return <section className="fn-pay">
        <h2 className="fn-plan-h2">Paying by hand, for now</h2>
        <p className="fn-plan-line">Card payment is not connected yet. Tap a method to see where the money goes, pay the price beside it, send the receipt, and the account is switched on.</p>
        <ul className="fn-pay-ways">
            {WAYS.map((w) => <li key={w.id} className={open === w.id ? 'is-open' : ''}>
                <button type="button" className="fn-pay-head" aria-expanded={open === w.id} onClick={() => setOpen(open === w.id ? '' : w.id)}>
                    <span className="fn-pay-name">{w.name}</span>
                    <span className="fn-pay-price">{w.month} {w.cur} a month · {w.year} {w.cur} a year</span>
                    <span className="fn-pay-chev" aria-hidden="true">{open === w.id ? '\u2212' : '+'}</span>
                </button>
                {open === w.id ? <div className="fn-pay-body">
                    <div className="fn-pay-addr">
                        <span className="fn-pay-value">{w.value}</span>
                        <button type="button" className="fn-pay-copy" onClick={() => copy(w.id, w.value)}>{copied === w.id ? 'Copied' : 'Copy'}</button>
                    </div>
                    <p className="fn-pay-hint">{w.hint}</p>
                    {w.id === 'paypal' ? <p className="fn-pay-hint"><a className="fn-plan-link" href={w.value} target="_blank" rel="noopener noreferrer">Open {w.value.replace('https://', '')}</a></p> : null}
                    <div className="fn-pay-receipt">
                        <a className="fn-plan-btn fn-plan-btn-gold fn-plan-btn-sm" href={wa('one month', w.month, w.cur, w.name)} target="_blank" rel="noopener noreferrer">Receipt: one month · {w.month} {w.cur}</a>
                        <a className="fn-plan-btn fn-plan-btn-line fn-plan-btn-sm" href={wa('a year', w.year, w.cur, w.name)} target="_blank" rel="noopener noreferrer">Receipt: one year · {w.year} {w.cur}</a>
                    </div>
                </div> : null}
            </li>)}
        </ul>
        <ol className="fn-pay-steps">
            <li><span>1</span><p>Pay {PAY.egp.month} EGP for one month or {PAY.egp.year} EGP for a year on the wallet or InstaPay, or {PAY.usd.month} USD or {PAY.usd.year} USD by PayPal from outside Egypt.</p></li>
            <li><span>2</span><p>Send the receipt on WhatsApp, with the email on your account.</p></li>
            <li><span>3</span><p>The account is switched on after the payment is checked.</p></li>
        </ol>
        <p className="fn-pay-hint">The receipt button inside each method opens WhatsApp with the plan and the amount already written in the message.</p>
    </section>;
}

/* ── a date the way the site writes dates ──────────────── */
function longDate(ms: number) {
    try { return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (_e) { return ''; }
}

type Rec = Awaited<ReturnType<typeof db.myPremiumDetail>>;

/* The plan record is read once per page, from the database when there is one. */
function usePremiumRecord(uid: string) {
    const [rec, setRec] = React.useState<Rec | 'loading'>('loading');
    React.useEffect(() => {
        let live = true;
        db.myPremiumDetail().then((r) => { if (live) setRec(r); });
        return () => { live = false; };
    }, [uid]);
    return rec;
}

/* ── upgrade: the one highlighted offer, and the code as the only way in ── */
export function UpgradePage() {
    const auth = useAuth();
    const { user } = auth;
    const premium = usePremium();
    const [code, setCode] = React.useState(''); const [msg, setMsg] = React.useState(''); const [bad, setBad] = React.useState(false);
    const [busy, setBusy] = React.useState(false);
    if (!user) return <Landing />;
    const redeem = async () => {
        setBusy(true);
        const r = await auth.redeem(code);
        setBusy(false);
        if (r === 'ok') { setBad(false); setMsg('Premium is on. Everything is open now.'); }
        else { setBad(true); setMsg(r === 'used' ? 'That code was already used.' : 'That code is not valid.'); }
    };
    return <Shell>
        <main className="fn-main fn-plan-page"><div className="fn-plan-inner fn-plan-narrow">
            <p className="fn-plan-eyebrow">Upgrade</p>
            <h1 className="fn-plan-title">Upgrade to Premium</h1>
            <p className="fn-plan-lede">One account, the whole site: every question, every exam, every video.</p>
            <div className="fn-plan-offer">
                <p className="fn-plan-flag">POPULAR</p>
                <p className="fn-plan-price"><span className="fn-plan-amount">{PRICE.month}</span><span className="fn-plan-cur">{PRICE.currency}</span><span className="fn-plan-per">a month</span></p>
                <p className="fn-plan-save">or {PRICE.year} {PRICE.currency} a year, {yearlySaving().toLowerCase()}</p>
                <p className="fn-plan-local">Paying locally: {PRICE.egpMonth} EGP a month or {PRICE.egpYear} EGP a year by Vodafone Cash or InstaPay.</p>
                <h2 className="fn-plan-h2">What premium unlocks</h2>
                <ul className="fn-plan-feats">
                    {TIER_PREMIUM.map((f) => <li key={f}><Tick />{f}</li>)}
                </ul>
                {premium ? <p className="fn-plan-on">Premium is on for this account.</p> : <React.Fragment>
                    <h2 className="fn-plan-h2">Have an invitation code?</h2>
                    <p className="fn-plan-line">Payment is not live yet. A code from the founder is the only way to switch premium on today.</p>
                    <label className="fn-plan-field"><span>Invitation code</span><input className="fn-plan-input" value={code} placeholder="FN-XXXX-XXXX" onChange={(e) => setCode(e.target.value)} /></label>
                    <button type="button" className="fn-plan-btn fn-plan-btn-gold" disabled={!code.trim() || busy} onClick={redeem}>{busy ? 'Checking...' : 'Unlock with this code'}</button>
                    {msg ? <p className={bad ? 'fn-plan-err' : 'fn-plan-ok'} role="status">{msg}</p> : null}
                </React.Fragment>}
            </div>
            <PaymentBlock />
            <p className="fn-plan-note-line">Prices are the platform's own, in dollars, with the Egyptian equivalent for anyone paying locally. There is no checkout and no card on this site.</p>
            <p className="fn-plan-line"><Link className="fn-plan-link" to="/pricing">See all three plans</Link></p>
        </div></main>
    </Shell>;
}

/* ── my subscription: the plan, since when, when it ends, what it opens ── */
export function SubscriptionPage() {
    const { user } = useAuth();
    const premium = usePremium();
    const rec = usePremiumRecord(user ? user.id : '');
    if (!user) return <Landing />;
    const known = rec !== 'loading' ? rec : null;
    const since = known && known.since ? known.since : premium ? null : user.createdAt;
    const until = known && known.until ? known.until : null;
    const source = known ? known.source : null;
    return <Shell>
        <main className="fn-main fn-plan-page"><div className="fn-plan-inner fn-plan-narrow">
            <p className="fn-plan-eyebrow">My subscription</p>
            <h1 className="fn-plan-title">{premium ? 'Premium' : 'Free'}</h1>
            <p className="fn-plan-lede">{premium ? 'Every section of the site is open on this account.' : 'The free area is open. Premium opens the rest.'}</p>
            <dl className="fn-plan-facts">
                <div><dt>Plan</dt><dd>{premium ? 'Premium' : 'Free'}</dd></div>
                <div><dt>On this plan since</dt><dd>{since ? longDate(since) : rec === 'loading' ? 'Reading...' : 'Not recorded'}</dd></div>
                <div><dt>Ends</dt><dd>{premium ? (until ? longDate(until) : 'No end date set') : 'Never'}</dd></div>
                <div><dt>How it was unlocked</dt><dd>{premium ? (source === 'admin' ? 'Granted by the founder' : source === 'code' ? 'A redeemed invitation code' : 'Not recorded') : 'Nothing to unlock'}</dd></div>
            </dl>
            <h2 className="fn-plan-h2">What this plan includes</h2>
            <ul className="fn-plan-feats">
                {(premium ? TIER_PREMIUM : TIER_FREE).map((f) => <li key={f}><Tick />{f}</li>)}
            </ul>
            {premium ? null : <React.Fragment>
                <h2 className="fn-plan-h2">Locked on this plan</h2>
                <ul className="fn-plan-feats">
                    {TIER_FREE_LOCKED.map((f) => <li key={f} className="fn-plan-off"><Cross />{f}</li>)}
                </ul>
            </React.Fragment>}
            <div className="fn-plan-actions">
                <Link className="fn-plan-btn fn-plan-btn-gold" to={premium ? '/premium' : '/pricing'}>{premium ? 'Open the premium dashboard' : 'See the plans'}</Link>
                <Link className="fn-plan-btn fn-plan-btn-line" to="/payments">Payment history</Link>
            </div>
        </div></main>
    </Shell>;
}

/* How long a grant runs, from the two dates the record holds. */
function spanText(since: number | null, until: number | null) {
    if (!since || !until) return '';
    const days = Math.round((until - since) / 86400000);
    const months = Math.round(days / 30);
    const label = months === 1 ? 'One month' : months === 12 ? 'One year' : `${months} months`;
    return `${label}, ends ${longDate(until)}`;
}

/* ── payment history: every unlock or grant on this account ── */
export function PaymentHistoryPage() {
    const { user } = useAuth();
    const premium = usePremium();
    const rec = usePremiumRecord(user ? user.id : '');
    if (!user) return <Landing />;
    const rows: { t: number; what: string; detail: string; span: string }[] = [];
    if (rec !== 'loading' && rec) {
        const span = spanText(rec.since, rec.until);
        rec.codes.forEach((c) => rows.push({ t: c.usedAt, what: 'Invitation code redeemed', detail: c.code, span }));
        if (rec.source === 'admin' && rec.since) rows.push({ t: rec.since, what: 'Granted by the founder', detail: 'Premium switched on for this account', span });
        if (rec.source === 'code' && rec.since && rec.codes.length === 0) rows.push({ t: rec.since, what: 'Invitation code redeemed', detail: 'The code is no longer on record', span });
    }
    rows.sort((a, b) => b.t - a.t);
    return <Shell>
        <main className="fn-main fn-plan-page"><div className="fn-plan-inner fn-plan-narrow">
            <p className="fn-plan-eyebrow">Payment history</p>
            <h1 className="fn-plan-title">Every unlock on this account</h1>
            <p className="fn-plan-lede">{premium ? 'Premium is on. Here is how it was switched on.' : 'Nothing has been unlocked on this account yet.'}</p>
            {rows.length === 0 ? <p className="fn-plan-line">{rec === 'loading' ? 'Reading the record...' : 'No unlocks yet.'}</p>
                : <ul className="fn-plan-rows">
                    {rows.map((r, i) => <li key={`${r.t}-${i}`}>
                        <span className="fn-plan-row-date">{r.t ? longDate(r.t) : 'Date not recorded'}</span>
                        <span className="fn-plan-row-what">{r.what}</span>
                        <span className="fn-plan-row-detail">{r.detail}</span>
                        {r.span ? <span className="fn-plan-row-span">{r.span}</span> : null}
                    </li>)}
                </ul>}
            <p className="fn-plan-note-line">Real payment is not connected yet, so there are no card payments to show. Premium is switched on by an invitation code from the founder, or granted by the founder directly.</p>
            <p className="fn-plan-line"><Link className="fn-plan-link" to="/subscription">Back to my subscription</Link></p>
        </div></main>
    </Shell>;
}
