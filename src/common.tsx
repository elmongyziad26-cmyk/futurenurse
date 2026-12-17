import React from 'react';
import { LangBar } from './lang';
import { Link, NavLink } from './files';
import * as db from './db';
import { loadFundamentals, seedFundamentalsIfEmpty } from './seed';
import { ADMIN_ROLE } from './flags';
import { CONTACT, CASH_MENU, DONATE } from './offer';
import { HelpDock } from './help';

/* ── accounts (development store: this browser only) ───── */
/* ── accounts (development store: this browser only) ───── */
type Auth = {
    user: db.User | null; ready: boolean;
    register: (first: string, family: string, email: string, pw: string) => Promise<string | null>;
    login: (email: string, pw: string) => Promise<string | null>;
    founderLogin: (email: string, pw: string) => Promise<string | null>;
    founderSetup: (first: string, email: string, pw: string) => Promise<string | null>;
    logout: () => void; redeem: (code: string) => Promise<'ok' | 'invalid' | 'used'>; refresh: () => void;
    recovery: boolean; linkProblem: string;
    requestReset: (email: string) => Promise<string | null>;
    setNewPassword: (pw: string) => Promise<string | null>;
    cancelRecovery: () => void;
};
const AuthCtx = React.createContext<Auth>({ user: null, ready: true, register: async () => null, login: async () => null, founderLogin: async () => null, founderSetup: async () => null, logout: () => undefined, redeem: async () => 'invalid', refresh: () => undefined,
    recovery: false, linkProblem: '', requestReset: async () => null, setNewPassword: async () => null, cancelRecovery: () => undefined });
const useAuth = () => React.useContext(AuthCtx);
/* Premium is the whole paid side of the site. A founder always has it. A grant carries an
   end date, and an account past that date is free again without anyone removing it. */
const usePremium = () => {
    const { user } = useAuth();
    if (!user) return false;
    if (user.role === ADMIN_ROLE) return true;
    if (!user.premium) return false;
    return !user.premiumUntil || user.premiumUntil > Date.now();
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function AuthProvider({ children }: { children: React.ReactNode }) {
    const [tick, setTick] = React.useState(0);
    const sid = db.session();
    const user = sid ? db.users().find((u) => u.id === sid) || null : null;
    const refresh = () => setTick(tick + 1);
    const [recovery, setRecovery] = React.useState(false);
    /* Nothing may be drawn as "signed out" until the session has actually been looked for.
       On a reload, and on every new deploy, the account is restored from the saved session
       a moment after the page appears; drawing the sign-in screen during that moment is
       what made a signed-in person look thrown out. */
    const [ready, setReady] = React.useState(!db.REMOTE);
    React.useEffect(() => { db.watchRecovery(setRecovery); }, []);
    /* With the database connected, a reload picks the Supabase session back up and fills
       the browser cache before the first screen reads anything. */
    React.useEffect(() => {
        if (!db.REMOTE) return;
        let gone = false;
        void (async () => {
            try {
                const u = await db.resumeRemote();
                if (u) {
                    await db.hydrate(u.id, u.role === ADMIN_ROLE);
                    if (u.role === ADMIN_ROLE) { const msg = await seedFundamentalsIfEmpty(); if (msg) console.log('[fundamentals]', msg); }
                    await loadFundamentals();
                }
            } catch (e) { console.warn('[auth] restore', e); }
            if (!gone) { setReady(true); refresh(); }
        })();
        return () => { gone = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const value: Auth = {
        user, ready, refresh,
        register: async (first, family, email, pw) => {
            if (!first.trim() || !family.trim()) return 'Enter your first name and your family name.';
            if (!EMAIL_RE.test(email.trim())) return 'Enter a valid email address.';
            if (pw.length < 8) return 'The password needs at least 8 characters.';
            if (db.users().some((u) => u.email === email.trim().toLowerCase())) return 'That email already has an account. Sign in instead.';
            let u: db.User;
            try { u = await db.createUser(first.trim(), family.trim(), email, pw, 'student'); }
            catch (e) { return (e as Error).message; }
            /* A new account starts empty. Whatever was practised in this browser without
               an account stays there for that visit and never follows anyone into an account. */
            db.setSession(u.id);
            if (db.REMOTE) { await db.hydrate(u.id, false); await loadFundamentals(); }
            refresh(); return null;
        },
        login: async (email, pw) => {
            let u: db.User | null;
            try { u = await db.checkLogin(email, pw, 'student'); }
            catch (e) { return (e as Error).message; }
            if (!u) return 'Wrong email or password.';
            db.setSession(u.id);
            if (db.REMOTE) {
                await db.hydrate(u.id, u.role === ADMIN_ROLE);
                if (u.role === ADMIN_ROLE) { const msg = await seedFundamentalsIfEmpty(); if (msg) console.log('[fundamentals]', msg); }
                await loadFundamentals();
            }
            refresh(); return null;
        },
        founderLogin: __ADMIN__ ? async (email, pw) => {
            let u: db.User | null;
            try { u = await db.checkLogin(email, pw, ADMIN_ROLE); }
            catch (e) { return (e as Error).message; }
            if (!u) return 'Wrong email or password.';
            db.setSession(u.id);
            if (db.REMOTE) {
                await db.hydrate(u.id, true);
                const msg = await seedFundamentalsIfEmpty();
                if (msg) console.log('[fundamentals]', msg);
                await loadFundamentals();
            }
            refresh(); return null;
        } : async () => 'Not available.',
        founderSetup: __ADMIN__ ? async (first, email, pw) => {
            if (!EMAIL_RE.test(email.trim())) return 'Enter a valid email address.';
            if (pw.length < 10) return 'Use at least 10 characters for the password.';
            const u = await db.createUser(first.trim() || 'Ziad', 'Elmongy', email, pw, ADMIN_ROLE);
            db.setSession(u.id); refresh(); return null;
        } : async () => 'Not available.',
        logout: () => { db.setSession(null); void db.signOutRemote(); refresh(); },
        recovery,
        linkProblem: db.linkProblem(),
        requestReset: async (email) => db.requestReset(email),
        setNewPassword: async (pw) => {
            const r = await db.setNewPassword(pw);
            if (r) return r;
            /* the recovery link signed them in, so pick the account up and carry on */
            const u = await db.resumeRemote();
            if (u) { await db.hydrate(u.id, u.role === ADMIN_ROLE); await loadFundamentals(); }
            setRecovery(false);
            if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search);
            refresh();
            return null;
        },
        cancelRecovery: () => setRecovery(false),
        redeem: async (code) => { if (!user) return 'invalid'; const r = await db.redeemCode(user.id, code); refresh(); return r; },
    };
    return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}


/* ── page header band ───────────────────────────────────── */
function Head({ eyebrow, title, sub, wide }: { eyebrow: string; title: string; sub?: string; wide?: boolean }) {
    return <div className="fn-pagehead">
        <div className={`fn-pagehead-inner${wide ? '' : ' fn-narrow'}`}>
            <p className="fn-label">{eyebrow}</p>
            <h1 className="fn-h1">{title}</h1>
            {sub ? <p className="fn-sub">{sub}</p> : null}
        </div>
    </div>;
}

/* ── the shell every page sits in ───────────────────────── */
function Shell({ children }: { children: React.ReactNode }) {
    const [open, setOpen] = React.useState(false);
    const { user } = useAuth();
    const premium = usePremium();
    /* Two areas, two menus. A free student sees only what a free student can open;
       premium entries appear the moment the account is on premium. */
    const nav: [string, string][] = premium
        ? [['/', 'Home'], ['/bank', 'Questions'], ['/flashcards', 'Flashcards'], ['/dictionary', 'Dictionary'], ['/daily', 'Daily quiz'], ['/exam', 'Exam'], ['/specialties', 'Specialties'], ['/videos', 'Videos'], ['/files', 'Files'], ['/mistakes', 'My mistakes'], ['/leaderboard', 'Leaderboard'], ['/progress', 'My progress'], ['/saved', 'Saved'], ['/profile', 'Profile'], ['/contact', 'Contact'], user ? ['/account', 'My account'] : ['/login', 'Sign in']]
        : [['/', 'Home'], ['/fundamentals', 'Fundamentals'], ['/daily', 'Daily quiz'], ['/leaderboard', 'Leaderboard'], ['/dictionary', 'Dictionary'], ['/files', 'Files'], ['/progress', 'My progress'], ['/contact', 'Contact'], user ? ['/account', 'My account'] : ['/login', 'Sign in']];
    if (__ADMIN__ && user && user.role === ADMIN_ROLE) nav.push(['/admin', 'Control room']);
    return <React.Fragment>
        <header className="fn-bar">
            <div className="fn-bar-inner">
                <Link className="fn-brand" to="/"><span className="fn-brand-name">Future Nurse</span><span className="fn-brand-sub">Nursing exam prep</span></Link>
                <button type="button" className="fn-menu-btn" aria-expanded={open} aria-controls="fn-menu" onClick={() => setOpen(!open)}>
                    <span className={`fn-burger${open ? ' is-open' : ''}`} aria-hidden="true"><i /><i /></span>{open ? 'Close' : 'Menu'}
                </button>
                <nav id="fn-menu" className={`fn-nav${open ? ' is-open' : ''}`} aria-label="Main">
                    {nav.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'} className="fn-nav-link" onClick={() => setOpen(false)}>{label}</NavLink>)}                    {premium ? null : <div className="fn-nav-premium">
                        <p>Premium opens every specialty.</p>
                        <Link className="fn-nav-unlock" to="/plan" onClick={() => setOpen(false)}>Unlock with a code</Link>
                    </div>}
                </nav>
            </div>
        </header>
        {/* the language picker above the translate button, on every student screen */}
        {__ADMIN__ ? null : <LangBar />}
        {children}
        {/* The student help sheet belongs to the site students use. The founder build leaves it out. */}
        {__ADMIN__ ? null : <HelpDock />}
        <SiteFooter />
    </React.Fragment>;
}

/* Where to follow the site. The public build shows these in the footer; the founder build
   does not. Adding the YouTube channel later is one more line here. */
export const SOCIAL: { label: string; href: string; icon: string }[] = [
    { label: 'Facebook', href: 'https://www.facebook.com/share/14y4Po8FxGA/', icon: 'facebook.png' },
    { label: 'YouTube', href: 'https://youtube.com/@ziadfuture_nurse', icon: 'youtube.png' },
    { label: 'Instagram', href: 'https://instagram.com/ziadfuture', icon: 'instagram.png' },
];

/* The founder's number, public by his own choice: one line to call, one to write on WhatsApp.
   It lives in offer.ts with the prices so the help assistant and the footer cannot disagree. */
export const PHONE = CONTACT;
const icon = (name: string) => `${import.meta.env.BASE_URL}badges/${name}`;

/* The donation line in the footer: the founder's Vodafone Cash number and his PayPal.Me page,
   below the three social links. The founder build carries neither. Both live in offer.ts. */
export { DONATE };

/* The quiet band at the bottom of every screen, the sign-up screen included: a visitor who
   never signs in still sees where to follow. Every route shows the same set. */
export function SiteFooter() {
    return <footer className="fn-foot">
        <div className="fn-foot-inner">
            <p className="fn-foot-brand">Future Nurse</p>
            <p className="fn-foot-line fn-foot-line-sm">Questions with Arabic explanations.</p>
            <ul className="fn-foot-links">
                {SOCIAL.map((s) => <li key={s.label}><a className="fn-foot-link" href={s.href} target="_blank" rel="noopener noreferrer"><img className="fn-foot-icon" src={icon(s.icon)} alt="" />{s.label}</a></li>)}
            </ul>
            {!DONATE.paypalUrl ? null : <ul className="fn-foot-links fn-foot-donate">
                <li><a className="fn-foot-link fn-foot-cash" href={CASH_MENU}><img className="fn-badge" src={icon('vodafone.svg')} alt="" />Vodafone Cash {DONATE.vodafoneCash}</a></li>
                <li><img className="fn-badge" src={icon('paypal.svg')} alt="" /><a className="fn-foot-link" href={DONATE.paypalUrl} target="_blank" rel="noopener noreferrer">PayPal</a></li>
            </ul>}
            <p className="fn-foot-line fn-foot-line-sm fn-foot-contact"><Link className="fn-foot-link" to="/contact">Contact</Link></p>
        </div>
    </footer>;
}

/* ── contact: every account and number in one place, one line each ───── */
export function ContactPage() {
    const row = (href: string, iconName: string | null, label: string, external = true) => (
        <li key={label}>
            <a className="fn-contact-row" href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                <img className={iconName && iconName.indexOf('.svg') > 0 ? 'fn-badge' : 'fn-contact-icon'} src={icon(iconName || 'phone.svg')} alt="" />{label}
            </a>
        </li>
    );
    return <Shell>
        <main className="fn-main"><Head eyebrow="Contact" title="Contact" sub="Every account and number in one place." /><div className="fn-main-inner fn-narrow">
            <ul className="fn-nolist fn-contact">
                {row(`tel:${PHONE.tel}`, 'phone.svg', `Call ${PHONE.local}`, false)}
                {row(PHONE.whatsapp, 'whatsapp.png', `WhatsApp ${PHONE.local}`)}
                {SOCIAL.map((s) => row(s.href, s.icon, s.label))}
                {row(CASH_MENU, 'vodafone.svg', `Vodafone Cash ${DONATE.vodafoneCash}`, false)}
                {row(DONATE.paypalUrl, 'paypal.svg', 'PayPal')}
            </ul>
            <p className="fn-tools-count">Tapping Vodafone Cash opens the transfer menu; the number on that line is the one to send to.</p>
        </div></main>
    </Shell>;
}

const PAGE_NAME: Record<string, string> = { '/': 'Home', '/fundamentals': 'Fundamentals', '/bank': 'Questions', '/flashcards': 'Flashcards', '/dictionary': 'Dictionary', '/daily': 'Daily quiz', '/exam': 'Exam', '/saved': 'Saved', '/profile': 'Profile', '/subjects': 'Subjects', '/progress': 'Progress', '/specialties': 'Specialties', '/videos': 'Videos', '/account': 'My account', '/register': 'Register', '/login': 'Sign in', '/admin': 'Control room', '/contact': 'Contact' };
const fmtDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/* ── a small progress meter ─────────────────────────────── */
function Bar({ pct, tone }: { pct: number; tone?: string }) {
    return <div className={`fn-meter ${tone || ''}`} role="img" aria-label={`${pct}%`}><span style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>;
}

export { AuthCtx, useAuth, usePremium, EMAIL_RE, AuthProvider, Head, Shell, Bar, PAGE_NAME, fmtDate, fmtDay };
export type { Auth };
