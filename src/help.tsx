import React from 'react';
import { Link } from './files';
import { CONTACT, TIER_FREE, TIER_PREMIUM } from './offer';
import * as db from './db';

/* ── the help assistant ─────────────────────────────────
   A round green button in the corner, and a conversation behind it: the questions are reply
   chips, the answers arrive as messages. Fixed answers written here, so it costs nothing to
   run, and every figure it can print comes from offer.ts, the same file the cards read. It
   never promises anything the site does not do. No payment number is printed: the answer
   sends the student to the row on the plans page where the number lives. */

type Help = { id: string; q: string; short: string; a: React.ReactNode };
type Turn = { id: string; me: boolean; body: React.ReactNode; at?: number; kind?: string; label?: string; media?: React.ReactNode };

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

/* A plain sentence for the database copy of an answer. The screen renders the full answer
   from ANSWERS by its id, so the link and the formatting survive. */
function plainAnswer(h: Help) {
    const text = { unlock: 'Premium opens with a code or a payment. Both are on the plans page.', pay: 'The payment methods and their numbers are on the plans page, one row per method.', receipt: 'Send the receipt to the founder on WhatsApp after paying.', lasts: 'Premium runs for the period you paid for, and the end date shows on your account.', free: 'The free area and what premium opens are listed on the plans page.', code: 'A code unlocks premium: type it in the box on the plans page.', founder: 'The founder answers on WhatsApp.' } as Record<string, string>;
    return text[h.id] || h.q;
}

export function HelpDock() {
    const [open, setOpen] = React.useState(false);
    const [turns, setTurns] = React.useState<Turn[]>([]);
    const [unread, setUnread] = React.useState(0);
    const [typed, setTyped] = React.useState('');
    const bodyRef = React.useRef<HTMLDivElement | null>(null);

    /* The conversation is the student's own message box: their questions and the answers,
       plus what the founder broadcasts and the automatic quiz announcement. It is loaded
       from their account, so two days away does not lose it, and what arrived while they
       were gone shows as unread on the button. */
    const load = React.useCallback(async (mark: boolean) => {
        const { turns: rows, lastRead } = await db.chatLoad();
        /* A message from the control room carries its own label, and a prize carries a badge,
           so a student can tell the founder's words from the site's own answers. */
        const shown = await Promise.all(rows.map(async (r) => {
            const help = r.helpId ? ANSWERS.find((h) => h.id === r.helpId) : undefined;
            const label = r.kind === 'prize' ? 'Prize' : r.kind === 'founder' ? 'From your teacher' : '';
            const lines = String(r.body || '').split('\n');
            /* a voice note or a picture arrives through a short-lived signed link */
            let media: React.ReactNode = null;
            if (r.mediaPath) {
                const url = await db.mediaUrl(r.mediaPath);
                if (url) media = r.mediaKind === 'image'
                    ? <img className="fn-wa-media" src={url} alt={r.mediaName || 'Picture'} />
                    : r.mediaKind === 'voice'
                        ? <audio controls src={url} />
                        : <a className="fn-help-link" href={url} target="_blank" rel="noopener noreferrer">{r.mediaName || 'File'}</a>;
            }
            return { id: r.id, me: r.me, at: r.at, kind: r.kind, label, media, body: help ? help.a : <React.Fragment>{lines.filter((l) => l !== '').map((ln, i) => <p key={i}>{ln}</p>)}</React.Fragment> } as Turn;
        }));
        setTurns(shown);
        setUnread(rows.filter((r) => !r.me && r.at > lastRead).length);
        /* the chat has the messages now; and if it is open, the student is looking at them */
        void db.chatDelivered();
        if (openRef.current) void db.chatSeen();
        if (mark) { await db.chatMarkRead(); setUnread(0); }
    }, []);
    React.useEffect(() => {
        void load(false);
        return db.onChatChange(() => { void load(false); });
    }, [load]);
    const openRef = React.useRef(false);
    React.useEffect(() => {
        openRef.current = open;
        if (!open) return;
        /* opening the panel always fetches again: a message that arrived while the app was
           in the background must be there when the student opens the chat */
        void load(false);
        void db.chatMarkRead();
        void db.chatSeen();
        setUnread(0);
    }, [open, load]);
    /* and while it is open, keep looking, so a new message appears without a reload */
    React.useEffect(() => {
        if (!open) return;
        const t = window.setInterval(() => { void load(false); }, 15000);
        return () => window.clearInterval(t);
    }, [open, load]);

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
            { id: `${h.id}-q-${t.length}`, me: true, body: <p>{h.q}</p> },
            { id: `${h.id}-a-${t.length}`, me: false, body: h.a },
        ]);
        void db.chatSend(true, h.q, 'help');
        void db.chatSend(false, plainAnswer(h), 'help', h.id);
    };

    return <React.Fragment>
        <button type="button" className={`fn-wa-btn${open ? ' is-open' : ''}`} aria-expanded={open} aria-controls="fn-wa-panel" aria-label={unread ? `Help and questions, ${unread} unread` : 'Help and questions'} onClick={() => setOpen(!open)}>
            <span className="fn-wa-glyph" aria-hidden="true">{open ? '\u00d7' : ''}</span>
            {!open && unread > 0 ? <span className="fn-wa-badge" aria-hidden="true">{unread > 9 ? '9+' : unread}</span> : null}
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
                        <div className="fn-wa-bubble">{t.me ? <p>{t.body}</p> : <React.Fragment>
                            {t.label ? <span className={`fn-wa-tag${t.kind === 'prize' ? ' is-prize' : ''}`}>{t.label}</span> : null}
                            {t.media}
                            {t.body}
                        </React.Fragment>}</div>
                    </div>)}
                </div>
                <div className="fn-wa-chips" role="group" aria-label="Questions">
                    {ANSWERS.map((h) => <button key={h.id} type="button" className="fn-wa-chip" onClick={() => ask(h)}>{h.short}</button>)}
                </div>
                <footer className="fn-wa-foot">
                    {/* a student can write back here; it lands in the founder's thread with them */}
                    <form className="fn-wa-send" onSubmit={(e) => {
                        e.preventDefault();
                        const text = typed.trim();
                        if (!text) return;
                        setTyped('');
                        void db.chatSend(true, text, 'help');
                        void load(false);
                    }}>
                        <input className="fn-wa-input" value={typed} placeholder="Write to the founder" aria-label="Write to the founder" onChange={(e) => setTyped(e.target.value)} />
                        <button type="submit" className="fn-wa-sendbtn" disabled={!typed.trim()}>Send</button>
                    </form>
                    <a className="fn-wa-talk" href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer">Talk to the founder on WhatsApp</a>
                </footer>
            </section>
        </React.Fragment>}
    </React.Fragment>;
}
