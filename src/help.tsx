import React from 'react';
import { Link } from './files';
import { PAY, CONTACT, TIER_FREE, TIER_PREMIUM } from './offer';

/* ── the help assistant ─────────────────────────────────
   Fixed answers, written here, so it costs nothing to run and cannot say a number that is
   not in offer.ts. It never promises anything the site does not do: every answer is a
   description of a screen the student can open. When the list does not cover the
   question, it says so and points at the founder on WhatsApp. */

type Help = { id: string; q: string; a: React.ReactNode };

const ANSWERS: Help[] = [
    {
        id: 'unlock',
        q: 'How do I unlock premium?',
        a: <React.Fragment>
            <p>Two ways, both on the plans page.</p>
            <p><strong>With a code:</strong> open <Link className="fn-help-link" to="/plan">Plans</Link>, type the code in the box under “Unlock with a code”, and press it. The account opens at once.</p>
            <p><strong>By paying:</strong> choose one month or a year, pay with one of the three methods below, then send the receipt on WhatsApp. The account is switched on after the payment is checked.</p>
        </React.Fragment>,
    },
    {
        id: 'pay',
        q: 'Where do I send the money?',
        a: <React.Fragment>
            <p>Inside Egypt, in pounds: Vodafone Cash on <strong>{PAY.wallet}</strong>, or InstaPay to <strong>{PAY.instapay}</strong>. That is {PAY.egp.month} EGP a month or {PAY.egp.year} EGP a year.</p>
            <p>From outside Egypt, in dollars: PayPal on <strong>{PAY.paypal.replace('https://', '')}</strong>, at {PAY.usd.month} USD a month or {PAY.usd.year} USD a year.</p>
            <p>The numbers stay hidden on the <Link className="fn-help-link" to="/plan">plans page</Link> until you tap the method you want, and each one has a copy button.</p>
        </React.Fragment>,
    },
    {
        id: 'receipt',
        q: 'How do I send the receipt?',
        a: <React.Fragment>
            <p>Open the <Link className="fn-help-link" to="/plan">plans page</Link> and tap the method you paid with. Under it there are two buttons: one for a month, one for a year. Tap the one you paid for.</p>
            <p>WhatsApp opens with the plan and the amount already written in the message. Add the email on your account, so the founder knows which account to open, and send it.</p>
        </React.Fragment>,
    },
    {
        id: 'length',
        q: 'How long does premium last, and what happens after?',
        a: <React.Fragment>
            <p>One month, or a year, counted from the day it is switched on. The end date is written on <Link className="fn-help-link" to="/subscription">My subscription</Link>.</p>
            <p>When the date passes, the site goes back to the free plan on its own. Your answers, exams and certificates stay where they are, and nothing is deleted.</p>
        </React.Fragment>,
    },
    {
        id: 'what',
        q: 'What is free, and what does premium open?',
        a: <React.Fragment>
            <p><strong>Free, with no account:</strong></p>
            <ul className="fn-help-list">{TIER_FREE.map((f) => <li key={f}>{f}</li>)}</ul>
            <p><strong>Premium adds:</strong></p>
            <ul className="fn-help-list">{TIER_PREMIUM.map((f) => <li key={f}>{f}</li>)}</ul>
        </React.Fragment>,
    },
    {
        id: 'code',
        q: 'Where do I get an invitation code?',
        a: <React.Fragment>
            <p>The founder makes the codes. Ask him on <a className="fn-help-link" href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp {CONTACT.local}</a> and he sends you one.</p>
            <p>Type it on the <Link className="fn-help-link" to="/plan">plans page</Link> under “Unlock with a code”.</p>
        </React.Fragment>,
    },
    {
        id: 'founder',
        q: 'How do I reach the founder?',
        a: <React.Fragment>
            <p>WhatsApp or call <strong>{CONTACT.local}</strong>.</p>
            <p>Every account and number is also on the <Link className="fn-help-link" to="/contact">contact page</Link>.</p>
        </React.Fragment>,
    },
];

export function HelpDock({ startWith = '' }: { startWith?: string }) {
    const [open, setOpen] = React.useState(false);
    const [pick, setPick] = React.useState(startWith);
    /* Escape closes the sheet, the way a phone user expects a panel to behave. */
    React.useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);
    return <React.Fragment>
        <button type="button" className="fn-help-btn" aria-expanded={open} aria-controls="fn-help-sheet" onClick={() => setOpen(!open)}>
            <span className="fn-help-mark" aria-hidden="true">?</span>{open ? 'Close' : 'Need help?'}
        </button>
        {!open ? null : <React.Fragment>
            <div className="fn-help-scrim" onClick={() => setOpen(false)} />
            <section className="fn-help-sheet" id="fn-help-sheet" role="dialog" aria-label="Help">
                <header className="fn-help-head">
                    <p className="fn-help-eyebrow">HELP</p>
                    <h2 className="fn-help-title">Ask about the site</h2>
                    <button type="button" className="fn-help-close" onClick={() => setOpen(false)} aria-label="Close help">Close</button>
                </header>
                <ul className="fn-help-list-q">
                    {ANSWERS.map((h) => <li key={h.id} className={pick === h.id ? 'is-open' : ''}>
                        <button type="button" className="fn-help-q" aria-expanded={pick === h.id} onClick={() => setPick(pick === h.id ? '' : h.id)}>
                            <span>{h.q}</span><span className="fn-help-chev" aria-hidden="true">{pick === h.id ? '\u2212' : '+'}</span>
                        </button>
                        {pick === h.id ? <div className="fn-help-a">{h.a}</div> : null}
                    </li>)}
                </ul>
                <p className="fn-help-fall">Not answered here? Ask the founder on <a className="fn-help-link" href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp {CONTACT.local}</a>. He is the only one who can change an account by hand.</p>
            </section>
        </React.Fragment>}
    </React.Fragment>;
}
