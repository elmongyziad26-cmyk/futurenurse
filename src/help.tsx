import React from 'react';
import { Link } from './files';
import { CONTACT, TIER_FREE, TIER_PREMIUM } from './offer';

/* ── the help assistant ─────────────────────────────────
   A round green button in the corner, and a conversation behind it: the questions are reply
   chips, the answers arrive as messages. Fixed answers written here, so it costs nothing to
   run, and every figure it can print comes from offer.ts, the same file the cards read. It
   never promises anything the site does not do. No payment number is printed: the answer
   sends the student to the row on the plans page where the number lives. */

type Help = { id: string; q: string; short: string; a: React.ReactNode };
type Turn = { id: string; me: boolean; body: React.ReactNode };

const ANSWERS: Help[] = [
    {
        id: 'unlock',
        q: 'How do I unlock premium?',
        short: 'Unlock premium',
        a: <React.Fragment>
            <p>Two ways, both on the plans page.</p>
            <p><strong>With a code:</strong> open <Link className="fn-help-link" to="/plan">Plans</Link>, type the code in the box under “Unlock with a code”, and press it. The account opens at once.</p>
            <p><strong>By paying:</strong> choose one month or a year, pay with one of the three methods, then send the receipt on WhatsApp. The account is switched on after the payment is checked.</p>
        </React.Fragment>,
    },
    {
        id: 'pay',
        q: 'Where do I send the money?',
        short: 'Where to pay',
        a: <React.Fragment>
            <p>Nothing is paid from this screen. Open the <Link className="fn-help-link" to="/plan">plans page</Link> and tap the method you want: Vodafone Cash, InstaPay, or PayPal for anyone outside Egypt.</p>
            <p>The row opens and shows where the money goes, with a copy button beside it. Pay the price written on that row, then send the receipt.</p>
            <p>Inside Egypt the two local methods take Egyptian pounds; PayPal takes dollars. Each row shows its own price in its own currency.</p>
        </React.Fragment>,
    },
    {
        id: 'receipt',
        q: 'How do I send the receipt?',
        short: 'Send the receipt',
        a: <React.Fragment>
            <p>Open the <Link className="fn-help-link" to="/plan">plans page</Link> and tap the method you paid with. Under it there are two buttons: one for a month, one for a year. Tap the one you paid for.</p>
            <p>WhatsApp opens with the plan and the amount already written in the message. Add the email on your account, so the founder knows which account to open, and send it.</p>
        </React.Fragment>,
    },
    {
        id: 'length',
        q: 'How long does premium last?',
        short: 'How long it lasts',
        a: <React.Fragment>
            <p>One month, or a year, counted from the day it is switched on. The end date is written on <Link className="fn-help-link" to="/subscription">My subscription</Link>.</p>
            <p>When the date passes, the site goes back to the free plan on its own. Your answers, exams and certificates stay where they are, and nothing is deleted.</p>
        </React.Fragment>,
    },
    {
        id: 'what',
        q: 'What is free, and what does premium open?',
        short: 'Free vs premium',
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
        short: 'Get a code',
        a: <React.Fragment>
            <p>The founder makes the codes. <a className="fn-help-link" href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer">Message him on WhatsApp</a> and he sends you one.</p>
            <p>Type it on the <Link className="fn-help-link" to="/plan">plans page</Link> under “Unlock with a code”.</p>
        </React.Fragment>,
    },
    {
        id: 'founder',
        q: 'How do I reach the founder?',
        short: 'Contact the founder',
        a: <React.Fragment>
            <p>Message him on <a className="fn-help-link" href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp</a>, or call from the <Link className="fn-help-link" to="/contact">contact page</Link>.</p>
            <p>He answers questions about an account, a payment or a code.</p>
        </React.Fragment>,
    },
];

const HELLO = <React.Fragment>
    <p>Hi. I can answer the usual questions about premium, payment and your account.</p>
    <p>Tap one below, or write to the founder if it is about your own account.</p>
</React.Fragment>;

export function HelpDock() {
    const [open, setOpen] = React.useState(false);
    const [turns, setTurns] = React.useState<Turn[]>([]);
    const bodyRef = React.useRef<HTMLDivElement | null>(null);

    /* New messages land at the bottom, the way a conversation does. */
    React.useEffect(() => {
        const el = bodyRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [turns, open]);
    React.useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    const ask = (h: Help) => {
        setTurns((t) => [
            ...t,
            { id: `${h.id}-q-${t.length}`, me: true, body: h.q },
            { id: `${h.id}-a-${t.length}`, me: false, body: h.a },
        ]);
    };

    return <React.Fragment>
        <button type="button" className={`fn-wa-btn${open ? ' is-open' : ''}`} aria-expanded={open} aria-controls="fn-wa-panel" aria-label="Help and questions" onClick={() => setOpen(!open)}>
            <span className="fn-wa-glyph" aria-hidden="true">{open ? '\u00d7' : ''}</span>
        </button>
        {!open ? null : <React.Fragment>
            <div className="fn-help-scrim" onClick={() => setOpen(false)} />
            <section className="fn-wa-panel" id="fn-wa-panel" role="dialog" aria-label="Help">
                <header className="fn-wa-head">
                    <span className="fn-wa-avatar" aria-hidden="true">FN</span>
                    <span className="fn-wa-who"><strong>Future Nurse help</strong><small>Answers about premium and payment</small></span>
                    <button type="button" className="fn-wa-close" onClick={() => setOpen(false)} aria-label="Close help">Close</button>
                </header>
                <div className="fn-wa-body" ref={bodyRef}>
                    <div className="fn-wa-msg is-in"><div className="fn-wa-bubble">{HELLO}</div></div>
                    {turns.map((t) => <div key={t.id} className={`fn-wa-msg ${t.me ? 'is-me' : 'is-in'}`}>
                        <div className="fn-wa-bubble">{t.me ? <p>{t.body}</p> : t.body}</div>
                    </div>)}
                </div>
                <div className="fn-wa-chips" role="group" aria-label="Questions">
                    {ANSWERS.map((h) => <button key={h.id} type="button" className="fn-wa-chip" onClick={() => ask(h)}>{h.short}</button>)}
                </div>
                <footer className="fn-wa-foot">
                    <a className="fn-wa-talk" href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer">Talk to the founder on WhatsApp</a>
                </footer>
            </section>
        </React.Fragment>}
    </React.Fragment>;
}
