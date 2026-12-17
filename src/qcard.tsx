/* The question card, in its own module.

   It used to live inside App.tsx, which meant every route that showed a question pulled
   the whole application behind it. Now the app and the question pages import the card
   from here, so a page that shows one question fetches one card, not thirty screens. */
import React from 'react';
import type { BankQ } from './data';
import { orderFor, newSeed } from './shuffle';

export const LEVEL_NAME: Record<string, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
export const KEYS = ['A', 'B', 'C', 'D'];
export const KEYS_AR = ['أ', 'ب', 'ج', 'د'];
export type Session = {
    ans: Record<string, boolean>; marks: Record<string, 'k' | 'u'>; bm: string[]; daily: Record<string, number>;
    rec: (rows: { id: string; ok: boolean }[]) => void; mark: (id: string, v: 'k' | 'u') => void; clearMarks: () => void;
    toggle: (id: string) => void; setDaily: (day: string, k: number) => void; setBm: (ids: string[]) => void;
};

export const SessionCtx = React.createContext<Session>({ ans: {}, marks: {}, bm: [], daily: {}, rec: () => undefined, mark: () => undefined, clearMarks: () => undefined, toggle: () => undefined, setDaily: () => undefined, setBm: () => undefined });

export function Mark({ on }: { on: boolean }) {
    return <svg width="13" height="14" viewBox="0 0 13 14" aria-hidden="true" focusable="false">
        <path d="M2.5 1.5h8v11L6.5 9.6 2.5 12.5z" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>;
}

export function Check() {
    return <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
        <path d="M2.5 7.4 5.6 10.5 11.5 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>;
}

export function SpeakButton({ text }: { text: string }) {
    const [on, setOn] = React.useState(false);
    const speak = () => {
        try {
            const synth = window.speechSynthesis;
            if (!synth) return;
            if (on) { synth.cancel(); setOn(false); return; }
            const u = new SpeechSynthesisUtterance(text);
            u.lang = 'ar-EG';
            const voice = synth.getVoices().find((v) => (v.lang || '').toLowerCase().indexOf('ar') === 0);
            if (voice) u.voice = voice;
            u.onend = () => setOn(false);
            u.onerror = () => setOn(false);
            synth.cancel(); synth.speak(u); setOn(true);
        } catch (_e) { setOn(false); }
    };
    return <button type="button" className="fn-ar-btn fn-ar-btn-in" onClick={speak} aria-label="Listen to the Arabic explanation">{on ? 'إيقاف' : '🔊 اسمع'}</button>;
}

export function QCard({ q, num, picked, onPick, compact, cta, seed, onRefresh, answeredBefore, figure }: { q: BankQ; num?: number; picked?: number; onPick?: (k: number) => void; compact?: boolean; cta?: React.ReactNode; seed?: string; onRefresh?: () => void; answeredBefore?: boolean; figure?: React.ReactNode }) {
    const [asking, setAsking] = React.useState(false);
    const [ar, setAr] = React.useState(true);
    const [ownSeed] = React.useState(newSeed);
    const sess = React.useContext(SessionCtx);
    const saved = sess.bm.indexOf(q.i) !== -1;
    /* answeredBefore covers an answer recorded before the site kept which option was
       picked: the question still reads as answered rather than looking untouched. */
    const revealed = picked !== undefined || !!answeredBefore;
    /* Options are drawn in a scrambled order so the correct one never sits in a fixed
       place. Everything below still speaks in original indices: answers, the picked
       option, and the reason that belongs to each option. */
    const order = React.useMemo(() => orderFor(q.i, seed || ownSeed, q.o.length), [q.i, seed, ownSeed, q.o.length]);
    const at = (idx: number) => order.indexOf(idx);
    const wrongs = order.filter((idx) => idx !== q.k);
    const gotIt = revealed && picked === q.k;
    return <article className="fn-card">
        <div className="fn-card-meta">
            <span className="fn-chip">{q.t} · {LEVEL_NAME[q.l]}</span>
            <span className="fn-card-tools">
                {num ? <span className="fn-card-count">#{num}</span> : null}
                {revealed && onRefresh ? <button type="button" className="fn-refresh" onClick={() => setAsking(true)}>Refresh</button> : null}
                {compact ? null : <button type="button" className={`fn-save${saved ? ' is-on' : ''}`} aria-pressed={saved} onClick={() => sess.toggle(q.i)}><Mark on={saved} />{saved ? 'Saved' : 'Save'}</button>}
            </span>
        </div>
        <p className="fn-question">{q.s}</p>
        {figure || null}
        <ul className="fn-options">
            {order.map((idx, pos) => {
                const text = q.o[idx];
                if (!revealed) {
                    return <li key={idx}>
                        <button type="button" className="fn-option fn-option-btn" onClick={() => onPick && onPick(idx)}>
                            <span className="fn-option-key">{KEYS[pos]}</span><span className="fn-option-text">{text}</span>
                        </button>
                    </li>;
                }
                const mine = picked === idx;
                return <li key={idx} className={`fn-option is-${idx === q.k ? 'right' : 'wrong'}${mine ? ' is-mine' : ''}`}>
                    <span className="fn-option-key">{KEYS[pos]}</span>
                    <span className="fn-option-text">{text}{mine ? <em className="fn-mine-tag"> Your answer</em> : null}</span>
                    {idx === q.k && <span className="fn-option-mark"><Check /></span>}
                </li>;
            })}
        </ul>
        {revealed && onRefresh && asking ? <div className="fn-refresh-confirm" role="alertdialog" aria-label="Clear your answer">
            <p>Your answer will be removed, and you can answer this question again.</p>
            <div className="fn-actions">
                <button type="button" className="fn-btn fn-btn-sm" onClick={() => { setAsking(false); onRefresh(); }}>Remove my answer</button>
                <button type="button" className="fn-btn fn-btn-line fn-btn-sm" onClick={() => setAsking(false)}>Keep it</button>
            </div>
        </div> : null}
        {revealed ? <React.Fragment>
            <p className="fn-verdict">{picked === -1 ? 'Not answered.' : picked === undefined ? 'You answered this before. Tap Refresh to answer it again.' : gotIt ? 'Correct.' : `Not quite. The answer is ${KEYS[at(q.k)]}.`}</p>
            {compact ? <details className="fn-wrongs fn-wrongs-details fn-right-details"><summary>Why this is right</summary>
                <p className="fn-answer-text">{q.n[q.k] || q.r}</p>
            </details> : <div className="fn-answer">
                <p className="fn-answer-label">Why this is right</p>
                <p className="fn-answer-text">{q.n[q.k] || q.r}</p>
            </div>}
            {compact && cta ? <div className="fn-start-cta-wrap">{cta}</div> : null}
            {compact ? <details className="fn-wrongs fn-wrongs-details"><summary>Why the others are wrong</summary>
                <ul>
                    {wrongs.map((idx) => <li key={idx}>
                        <span className="fn-wrong-text">{KEYS[at(idx)]}. {q.o[idx]}{picked === idx ? ' (your answer)' : ''}</span>
                        <span className="fn-wrong-why">{q.n[idx]}</span>
                    </li>)}
                </ul>
            </details> : <div className="fn-wrongs">
                <p className="fn-wrongs-label">Why the others are wrong</p>
                <ul>
                    {wrongs.map((idx) => <li key={idx}>
                        <span className="fn-wrong-text">{KEYS[at(idx)]}. {q.o[idx]}{picked === idx ? ' (your answer)' : ''}</span>
                        <span className="fn-wrong-why">{q.n[idx]}</span>
                    </li>)}
                </ul>
            </div>}
            {q.as || q.ar || (q.ao && q.ao.length) ? <div className="fn-ar-block">
                <div className="fn-ar-head"><span className="fn-ar-tag">الشرح بالعربي</span><SpeakButton text={[q.as, (q.ao || [])[q.k], (q.an || [])[q.k] || q.ar].filter(Boolean).join('. ')} /><button type="button" className="fn-ar-btn fn-ar-btn-in" aria-expanded={ar} onClick={() => setAr(!ar)}>{ar ? 'إخفاء' : 'إظهار'}</button></div>
            {ar ? <div className="fn-ar" dir="rtl" lang="ar" translate="no">
                {q.as ? <p className="fn-ar-q">{q.as}</p> : null}
                {(q.ao || [])[q.k] ? <p className="fn-ar-line"><strong>الإجابة الصحيحة ({KEYS_AR[at(q.k)]}):</strong> {(q.ao || [])[q.k]}</p> : null}
                <p className="fn-ar-line">{(q.an || [])[q.k] || q.ar}</p>
                {(q.ao || []).length ? <ul className="fn-ar-list">
                    {order.map((idx, pos) => idx === q.k ? null : <li key={idx}><strong>{KEYS_AR[pos]}. {(q.ao || [])[idx]}</strong><span>{(q.an || [])[idx]}</span></li>)}
                </ul> : null}
            </div> : null}
            </div> : null}
        </React.Fragment> : <p className="fn-hint">Pick an answer to see if you are right, and why.</p>}
    </article>;
}
