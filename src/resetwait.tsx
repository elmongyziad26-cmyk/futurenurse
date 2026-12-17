/* The waiting side of a forgotten password, shared by the front door and the sign-in screen.
   The page keeps the address and a ticket, asks the database every few seconds whether the
   founder has sent a link yet, and switches to the set-password screen the moment one
   arrives. A reload must not lose the wait, so it lives in local storage. */
import * as React from 'react';
import * as db from './db';

export const WAIT_KEY = 'fn.resetWait';
export type ResetWait = { email: string; waiter: string; at: number };

export function readWait(): ResetWait | null {
    try {
        const raw = window.localStorage.getItem(WAIT_KEY);
        if (!raw) return null;
        const w = JSON.parse(raw) as ResetWait;
        return w && w.email && w.waiter ? w : null;
    } catch (_e) { return null; }
}

export function saveWait(w: ResetWait | null) {
    try {
        if (w) window.localStorage.setItem(WAIT_KEY, JSON.stringify(w));
        else window.localStorage.removeItem(WAIT_KEY);
    } catch (_e) { /* private mode: the wait still works until the page is closed */ }
}

/* the screen that chooses the new password, with the address kept for the sign-in after */
export function goToSetPassword(token: string, email: string) {
    saveWait(null);
    const keep = email ? `&e=${encodeURIComponent(email)}` : '';
    window.location.hash = `#/set-password?t=${encodeURIComponent(token)}${keep}`;
}

export function useResetWait() {
    const [wait, setWait] = React.useState<ResetWait | null>(() => readWait());
    const [checking, setChecking] = React.useState(false);
    const [checkedAt, setCheckedAt] = React.useState(0);

    const look = React.useCallback(async (w: ResetWait) => {
        setChecking(true);
        let token: string | null = null;
        try { token = await db.claimPasswordLink(w.waiter); } catch (_e) { token = null; }
        setChecking(false);
        setCheckedAt(Date.now());
        if (token) goToSetPassword(token, w.email);
    }, []);

    React.useEffect(() => {
        if (!wait) return;
        const t = window.setInterval(() => { void look(wait); }, 4000);
        return () => window.clearInterval(t);
    }, [wait, look]);

    const start = React.useCallback(async (email: string) => {
        const waiter = (window.crypto && 'randomUUID' in window.crypto)
            ? window.crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const w: ResetWait = { email: email.trim().toLowerCase(), waiter, at: Date.now() };
        await db.requestResetLink(email, waiter);
        saveWait(w);
        setWait(w);
        setCheckedAt(0);
    }, []);

    const clear = React.useCallback(() => { saveWait(null); setWait(null); setCheckedAt(0); }, []);

    return { wait, checking, checkedAt, look, start, clear };
}

/* the card itself: the same words on both screens */
export function WaitCard({ email, checking, checkedAt, onCheck, onClear }: { email: string; checking: boolean; checkedAt: number; onCheck: () => void; onClear: () => void }) {
    return <div className="fn-card fn-wait">
        <p className="fn-wait-line">Your request is with your teacher for <strong>{email}</strong>.</p>
        <p className="fn-sub">The moment he sends the link, this page opens the screen to choose a new password by itself. You can leave it open.</p>
        <p className="fn-tools-count" role="status">{checking ? 'Checking...' : checkedAt ? `Checked ${new Date(checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}. Nothing yet.` : 'Checking every few seconds.'}</p>
        <div className="fn-actions">
            <button type="button" className="fn-btn fn-btn-sm" disabled={checking} onClick={onCheck}>{checking ? 'Checking...' : 'Check again'}</button>
            <button type="button" className="fn-btn fn-btn-sm fn-btn-line" onClick={onClear}>Use a different email</button>
        </div>
        <p className="fn-tools-count">If nothing arrives, ask your teacher for the link. Nothing is broken on your side.</p>
    </div>;
}
