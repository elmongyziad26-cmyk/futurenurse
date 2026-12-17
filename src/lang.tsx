/* ── the language picker ──────────────────────────────────
   A picker above a Translate button, on every screen of the student site. The default is
   guessed from the visitor's own country, which the browser already tells us in its time
   zone: no lookup, no request, nothing to pay for. The translation itself is Google's free
   in-place translator, which reads the page and rewrites it in the chosen language.

   The picker never changes the address and never leaves the site. English is the page's own
   language, so choosing it just removes the translator again. */
import React from 'react';

export type Lang = { code: string; english: string; native: string };

/* The list Ziad saw on the mockup: his own audience first. Cutting one is deleting a line. */
export const LANGS: Lang[] = [
    { code: 'en', english: 'English', native: 'English' },
    { code: 'ar', english: 'Arabic', native: 'العربية' },
    { code: 'fr', english: 'French', native: 'Français' },
    { code: 'fil', english: 'Filipino', native: 'Filipino' },
    { code: 'hi', english: 'Hindi', native: 'हिन्दी' },
    { code: 'ur', english: 'Urdu', native: 'اردو' },
    { code: 'id', english: 'Indonesian', native: 'Bahasa Indonesia' },
    { code: 'pt', english: 'Portuguese', native: 'Português' },
    { code: 'tr', english: 'Turkish', native: 'Türkçe' },
];

const RTL = ['ar', 'ur', 'fa', 'he'];
const KEY = 'fn.lang';
const GT_COOKIE = 'googtrans';

/* Time zone to language and country. A country we do not list falls back to English, which
   is what the site is written in anyway. */
const TZ: Record<string, [string, string]> = {
    'Africa/Cairo': ['ar', 'Egypt'], 'Africa/Alexandria': ['ar', 'Egypt'],
    'Asia/Riyadh': ['ar', 'Saudi Arabia'], 'Asia/Dubai': ['ar', 'the Emirates'],
    'Asia/Kuwait': ['ar', 'Kuwait'], 'Asia/Qatar': ['ar', 'Qatar'], 'Asia/Bahrain': ['ar', 'Bahrain'],
    'Asia/Muscat': ['ar', 'Oman'], 'Asia/Amman': ['ar', 'Jordan'], 'Asia/Beirut': ['ar', 'Lebanon'],
    'Asia/Baghdad': ['ar', 'Iraq'], 'Asia/Damascus': ['ar', 'Syria'], 'Africa/Khartoum': ['ar', 'Sudan'],
    'Africa/Tripoli': ['ar', 'Libya'], 'Africa/Tunis': ['ar', 'Tunisia'], 'Africa/Algiers': ['ar', 'Algeria'],
    'Africa/Casablanca': ['ar', 'Morocco'], 'Asia/Gaza': ['ar', 'Palestine'], 'Asia/Hebron': ['ar', 'Palestine'],
    'Asia/Manila': ['fil', 'the Philippines'],
    'Asia/Kolkata': ['hi', 'India'], 'Asia/Calcutta': ['hi', 'India'],
    'Asia/Karachi': ['ur', 'Pakistan'],
    'Asia/Jakarta': ['id', 'Indonesia'], 'Asia/Makassar': ['id', 'Indonesia'], 'Asia/Jayapura': ['id', 'Indonesia'],
    'America/Sao_Paulo': ['pt', 'Brazil'], 'America/Fortaleza': ['pt', 'Brazil'], 'America/Manaus': ['pt', 'Brazil'],
    'Europe/Istanbul': ['tr', 'Turkey'],
    'Europe/Paris': ['fr', 'France'], 'Africa/Dakar': ['fr', 'Senegal'], 'Africa/Abidjan': ['fr', 'Côte d’Ivoire'],
    'Africa/Lagos': ['en', 'Nigeria'], 'Africa/Accra': ['en', 'Ghana'], 'Africa/Nairobi': ['en', 'Kenya'],
};

function guess(): { code: string; country: string } {
    let tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_e) { tz = ''; }
    if (tz && TZ[tz]) return { code: TZ[tz][0], country: TZ[tz][1] };
    /* no time zone we know: fall back to the browser's own language, if we carry it */
    const nav = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
    const two = nav.slice(0, 2).toLowerCase();
    const found = LANGS.find((l) => l.code === two);
    return { code: found ? found.code : 'en', country: '' };
}

export function currentLang(): string {
    try {
        const saved = window.localStorage.getItem(KEY);
        if (saved && LANGS.some((l) => l.code === saved)) return saved;
    } catch (_e) { /* private mode */ }
    return guess().code;
}

function saveLang(code: string) {
    try { window.localStorage.setItem(KEY, code); } catch (_e) { /* private mode */ }
}

/* Google's translator reads this cookie on load and rewrites the page by itself. */
function setCookie(code: string) {
    const host = window.location.hostname;
    const kill = `; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
    if (code === 'en') {
        document.cookie = `${GT_COOKIE}=${kill}`;
        document.cookie = `${GT_COOKIE}=${kill}; domain=${host}`;
        document.cookie = `${GT_COOKIE}=${kill}; domain=.${host}`;
        return;
    }
    const v = `/en/${code}`;
    document.cookie = `${GT_COOKIE}=${v}; path=/`;
    document.cookie = `${GT_COOKIE}=${v}; path=/; domain=${host}`;
    document.cookie = `${GT_COOKIE}=${v}; path=/; domain=.${host}`;
}

function loadTranslator() {
    const w = window as unknown as { google?: { translate?: unknown }; __fnGtInit?: () => void };
    if (document.getElementById('fn-gt-script') || !w.google) {
        if (document.getElementById('fn-gt-script')) return;
        w.__fnGtInit = () => {
            const g = (window as unknown as { google: { translate: { TranslateElement: new (o: unknown, el: string) => void } } }).google;
            new g.translate.TranslateElement({ pageLanguage: 'en', autoDisplay: false }, 'fn-gt');
        };
        const s = document.createElement('script');
        s.id = 'fn-gt-script';
        s.src = 'https://translate.google.com/translate_a/element.js?cb=__fnGtInit';
        s.async = true;
        document.body.appendChild(s);
    }
}

/* The page's own direction, so Arabic and Urdu read right to left once translated. */
function setDirection(code: string) {
    const rtl = RTL.indexOf(code) !== -1;
    document.documentElement.lang = code === 'en' ? 'en' : code;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
}

export function LangBar() {
    const guessed = React.useMemo(() => guess(), []);
    /* The page is written in English, so it starts in English even when the visitor's own
       country suggests something else: the guess is offered as Suggested, one tap away. */
    const [active, setActive] = React.useState<string>(() => {
        try { const saved = window.localStorage.getItem(KEY); return saved && LANGS.some((l) => l.code === saved) ? saved : 'en'; } catch (_e) { return 'en'; }
    });
    const [pending, setPending] = React.useState<string>(active);
    const [open, setOpen] = React.useState(false);

    React.useEffect(() => {
        setDirection(active);
        if (active !== 'en') loadTranslator();
    }, [active]);

    const nameOf = (code: string) => (LANGS.find((l) => l.code === code) || LANGS[0]).english;
    const nativeOf = (code: string) => (LANGS.find((l) => l.code === code) || LANGS[0]).native;

    const apply = () => {
        saveLang(pending);
        setCookie(pending);
        setActive(pending);
        window.location.reload();
    };
    const changed = pending !== active;

    return <div className="fn-langbar">
        <div className="fn-langbar-in">
            <button type="button" className="fn-lang-pick" aria-expanded={open} aria-haspopup="listbox" onClick={() => setOpen(!open)}>
                <span className="fn-lang-globe" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.7 2.6 15.3 0 18M12 3c-2.6 2.7-2.6 15.3 0 18" /></svg>
                </span>
                <span className="fn-lang-now">{pending === 'en' ? 'English' : nativeOf(pending)}</span>
                <span className="fn-lang-chev" aria-hidden="true">▾</span>
            </button>
            <button type="button" className="fn-lang-go" disabled={!changed} onClick={apply}>{changed ? `Translate to ${nameOf(pending)}` : active === 'en' ? 'Translate this page' : `Showing ${nameOf(active)}`}</button>
        </div>
        {open ? <div className="fn-lang-sheet" role="listbox" aria-label="Language">
            <div className="fn-lang-sheet-in">
                <p className="fn-lang-head">Language</p>
                {guessed.country ? <p className="fn-lang-sub">Suggested for {guessed.country}: {nativeOf(guessed.code)}</p> : <p className="fn-lang-sub">Pick the language you read best.</p>}
                {LANGS.map((l) => <button key={l.code} type="button" role="option" aria-selected={pending === l.code} className={`fn-lang-row${pending === l.code ? ' is-on' : ''}`} onClick={() => { setPending(l.code); setOpen(false); }}>
                    <span className="fn-lang-native">{l.native}</span>
                    {guessed.code === l.code ? <span className="fn-lang-tag">Suggested</span> : null}
                    <span className="fn-lang-eng">{l.english}</span>
                </button>)}
                <button type="button" className="fn-btn fn-btn-line fn-btn-sm fn-lang-close" onClick={() => setOpen(false)}>Close</button>
            </div>
        </div> : null}
    </div>;
}
