import React from 'react';
import * as db from './db';

/* ── notifications ───────────────────────────────────────
   One visible button on the home screen, never a hidden switch. One tap asks the browser
   for permission. A student who says no keeps the button and is never asked again on its
   own: the site only asks when the button is tapped. On an iPhone the browser cannot ask
   until the site is on the Home Screen, so the button explains that instead of doing
   nothing. */

const KEY = 'fn.db.notify';
/* The public key arrives as base64url text; the browser wants the raw bytes. */
function urlBase64(v: string) {
    const pad = '='.repeat((4 - (v.length % 4)) % 4);
    const raw = atob((v + pad).replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
    return out;
}
const read = () => { try { return window.localStorage.getItem(KEY) || ''; } catch (_e) { return ''; } };
const write = (v: string) => { try { window.localStorage.setItem(KEY, v); } catch (_e) { /* storage blocked */ } };

const canAsk = () => typeof window !== 'undefined' && 'Notification' in window;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

export function NotifyCard() {
    const [state, setState] = React.useState(read());
    const [steps, setSteps] = React.useState(false);
    const [busy, setBusy] = React.useState(false);
    const needsInstall = isIOS() && !installed();
    const on = state === 'on';

    /* One tap: the browser asks, then the page registers the service worker and hands the
       subscription to the account. That subscription is what the server's sender reaches. */
    const subscribe = async () => {
        try {
            if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported';
            const key = await db.pushPublicKey();
            if (!key) return 'nokey';
            const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
            await navigator.serviceWorker.ready;
            const existing = await reg.pushManager.getSubscription();
            const sub = existing || await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64(key),
            });
            const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
            if (!json.endpoint || !json.keys || !json.keys.p256dh || !json.keys.auth) return 'bad';
            const err = await db.savePushSubscription({ endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth });
            return err ? 'save' : 'ok';
        } catch (_e) { return 'fail'; }
    };
    const ask = async () => {
        if (needsInstall) { setSteps(true); return; }
        if (!canAsk()) { setState('off'); write('off'); return; }
        setBusy(true);
        let answer = 'denied';
        try { answer = await Notification.requestPermission(); } catch (_e) { answer = 'denied'; }
        if (answer === 'granted') {
            const result = await subscribe();
            if (result !== 'ok') { setBusy(false); setState('off'); write('off'); return; }
        }
        setBusy(false);
        const next = answer === 'granted' ? 'on' : 'off';
        setState(next); write(next);
    };
    const off = () => { setState('off'); write('off'); void db.removePushSubscription(); };

    return <React.Fragment>
        <section className="fn-note-card">
            <p className="fn-note-eyebrow">NOTIFICATIONS</p>
            {on
                ? <React.Fragment>
                    <h2 className="fn-note-title">Notifications are on</h2>
                    <p className="fn-note-line">You will get a nudge when the daily quiz is live. Nothing else.</p>
                    <div className="fn-note-actions"><button type="button" className="fn-note-btn fn-note-btn-line" onClick={off}>Turn off</button></div>
                </React.Fragment>
                : <React.Fragment>
                    <h2 className="fn-note-title">Get a nudge when the daily quiz is live</h2>
                    <p className="fn-note-line">One tap to allow it. The site sends the daily quiz and the odd exam reminder, nothing else.</p>
                    <div className="fn-note-actions">
                        <button type="button" className="fn-note-btn" disabled={busy} onClick={ask}>{busy ? 'Asking...' : 'Turn on notifications'}</button>
                    </div>
                    {state === 'off' ? <p className="fn-note-small">You said no earlier. The button stays here, and nothing asks you again on its own.</p> : null}
                    {needsInstall ? <p className="fn-note-small">On an iPhone this only works once the site is on your Home Screen.</p> : null}
                </React.Fragment>}
        </section>
        {!steps ? null : <React.Fragment>
            <div className="fn-help-scrim" onClick={() => setSteps(false)} />
            <section className="fn-help-sheet" role="dialog" aria-label="Add to Home Screen">
                <header className="fn-help-head">
                    <p className="fn-help-eyebrow">IPHONE</p>
                    <h2 className="fn-help-title">Add the site to your Home Screen</h2>
                    <button type="button" className="fn-help-close" onClick={() => setSteps(false)} aria-label="Close">Close</button>
                </header>
                <ol className="fn-steps">
                    <li><span>1</span><p>Open this site in <strong>Safari</strong>.</p></li>
                    <li><span>2</span><p>Tap the <strong>Share</strong> button at the bottom of the screen (the square with an arrow pointing up).</p></li>
                    <li><span>3</span><p>Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</p></li>
                    <li><span>4</span><p>Open Future Nurse from the new icon, come back to this screen, and tap <strong>Turn on notifications</strong>.</p></li>
                </ol>
                <p className="fn-help-fall">On Android, Chrome asks straight away: tap the button and allow it.</p>
            </section>
        </React.Fragment>}
    </React.Fragment>;
}

/* The founder's side: one message to everyone who allowed it. The send itself needs the
   push key, which is not connected yet, so this panel is the screen and the honest state. */
export function NudgePanel() {
    const [title, setTitle] = React.useState('The daily quiz is live');
    const [body, setBody] = React.useState('A new question is up. Two minutes, then back to your day.');
    const [msg, setMsg] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [sent, setSent] = React.useState<{ id: string; body: string; at: number }[] | null>(null);
    const students = db.users().filter((u) => u.role === 'student').length;
    React.useEffect(() => { db.broadcasts().then((r) => setSent(r || [])).catch(() => setSent([])); }, []);
    /* A broadcast is one message that every student's chat shows, with the round button
       carrying an unread mark until they open it. The record below is what actually went
       out, newest first. */
    const send = async () => {
        const text = body.trim();
        if (!text) { setMsg('Write the message first.'); return; }
        setBusy(true);
        const err = await db.sendBroadcast(text);
        setBusy(false);
        if (err) { setMsg(`Not sent: ${err}`); return; }
        setMsg('Sent. It is in every student\'s chat now.');
        const r = await db.broadcasts();
        setSent(r || []);
    };
    return <div className="fn-nudge">
        <h3 className="fn-h3 fn-tight">Send a message to every student</h3>
        <p className="fn-sub">It arrives inside the help conversation on every account, with an unread mark on the green button until they open it. It goes out under the site's name.</p>
        <label className="fn-field"><span>Title</span><input className="fn-input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="fn-field"><span>Message</span><textarea className="fn-input" rows={3} value={body} onChange={(e) => setBody(e.target.value)} /></label>
        <p className="fn-sub">On the phone it reads:</p>
        <div className="fn-nudge-preview">
            <span className="fn-nudge-icon" aria-hidden="true">FN</span>
            <div><p className="fn-nudge-app">Future Nurse</p><p className="fn-nudge-t">{title || 'Title'}</p><p className="fn-nudge-b">{body || 'Message'}</p></div>
        </div>
        <div className="fn-actions">
            <button type="button" className="fn-btn fn-btn-sm" disabled={busy || !db.REMOTE} onClick={send}>{busy ? 'Sending' : `Send to ${students} student${students === 1 ? '' : 's'}`}</button>
        </div>
        {db.REMOTE ? null : <p className="fn-tools-count">Sending works on the live site, where the messages are stored. This is the development build.</p>}
        {msg ? <p className="fn-tools-count">{msg}</p> : null}
        <h3 className="fn-h3">What has gone out</h3>
        {sent === null ? <p className="fn-sub">Reading the record...</p>
            : sent.length === 0 ? <p className="fn-sub">Nothing sent yet.</p>
            : <ul className="fn-saved-list">{sent.map((b) => <li key={b.id}><span className="fn-chip">{new Date(b.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span><span>{b.body}</span></li>)}</ul>}
    </div>;
}
