import * as db from './db';

export type BankQ = {
    i: string; t: string; l: string; s: string; o: string[]; k: number; r: string; n: string[];
    as: string; ao: string[]; ar: string; an: string[]; custom?: boolean;
};
export type Topic = { n: string; a: string };

/* The premium bank is fetched as JSON rather than compiled into the script.
   It is 844 KB, and it used to arrive inside the one blocking file every visitor
   had to download and parse before anything appeared. Now it is a separate request,
   fetched in parallel and parsed as data, and the question preview page does not
   wait for it at all. */
export let BASE: BankQ[] = [];

function build(): BankQ[] {
    const ed = db.edits(); const hid = db.hidden();
    const base = BASE.filter((q) => hid.indexOf(q.i) === -1).map((q) => (ed[q.i] ? ({ ...q, ...ed[q.i] } as BankQ) : q));
    const extra = db.customQ().filter((q) => q.status === 'published').map((q) => ({ ...q, as: q.as || '', ao: q.ao || [], ar: q.ar || '', an: q.an || [], custom: true } as BankQ));
    return [...base, ...extra];
}
export let Q: BankQ[] = [];
export let TOPICS: Topic[] = [];
export const topicAr: Record<string, string> = {};

let bankLoaded = false;
export const bankReady = () => bankLoaded;

/* Reads the bank once and fills the live bindings above. Anything that imports Q,
   TOPICS or QBYID sees the filled values afterwards. */
export async function loadBank(): Promise<void> {
    if (bankLoaded) return;
    const url = new URL('data/bank.json', document.baseURI).href;
    const res = await fetch(url, { cache: 'force-cache' });
    if (!res.ok) throw new Error('bank ' + res.status);
    const bank = await res.json() as { q: BankQ[]; topics: Topic[] };
    BASE = bank.q;
    Q = build();
    const own = bank.topics || [];
    TOPICS = [...own, ...db.customSubjects().filter((s) => own.every((t) => t.n !== s.n))];
    TOPICS.forEach((t) => { topicAr[t.n] = t.a; });
    Q.forEach((q, i) => { QBYID[q.i] = i; });
    bankLoaded = true;
}

/* One request for the bank, whoever asks first. The front door never asks: only a screen
   that actually reads questions does, so a visitor who reads the landing and leaves
   downloads none of the 864 KB. */
let bankPromise: Promise<void> | null = null;
export function loadBankOnce(): Promise<void> {
    if (!bankPromise) {
        bankPromise = loadBank()
            .then(() => { window.dispatchEvent(new Event('fn:bank')); })
            .catch(() => { /* the app shows its own empty state */ });
    }
    return bankPromise;
}

export type Spec = { id: string; name: string; ar: string; desc: string; subjects: string[]; kind?: string; custom?: boolean };
const DEFAULT_SPECS: Spec[] = [
    { id: 'foundations', name: 'Foundations and Pharmacology', ar: 'الأساسيات والأدوية', desc: 'The base every nurse builds on: how the body works, how medicines act, how to prevent infection and how to give first aid.', subjects: ['Fundamentals of Nursing', 'Pharmacology', 'Anatomy and Physiology', 'Nutrition', 'Infection Control', 'First Aid and Basic Life Support'], kind: 'Basic Sciences' },
    { id: 'adult', name: 'Adult Health (Medical-Surgical)', ar: 'صحة البالغين (باطنة وجراحة)', desc: 'Care of adults with illness or surgery, organised by body system and by condition.', subjects: ['Adult Nursing', 'Cardiovascular Nursing', 'Respiratory Nursing', 'Renal and Urology Nursing', 'Endocrine Nursing', 'Hematology Nursing', 'Oncology Nursing', 'Orthopedic Nursing', 'Perioperative Nursing'], kind: 'Clinical' },
    { id: 'family', name: 'Maternal, Newborn and Child', ar: 'الأمومة والوليد والطفل', desc: 'Pregnancy, birth, the newborn, childhood illness and family planning.', subjects: ['Maternal and Newborn', 'Pediatrics', 'Reproductive Health and Family Planning'], kind: 'Clinical' },
    { id: 'mental', name: 'Mental Health', ar: 'الصحة النفسية', desc: 'Psychiatric conditions, therapeutic communication and safe care.', subjects: ['Psychiatric and Mental Health Nursing'], kind: 'Clinical' },
    { id: 'older', name: 'Older Adults', ar: 'كبار السن', desc: 'Ageing, frailty, falls, dementia and safe use of many medicines at once.', subjects: ['Gerontological Nursing'], kind: 'Clinical' },
    { id: 'critical', name: 'Critical and Emergency Care', ar: 'الرعاية الحرجة والطوارئ', desc: 'Sudden and life-threatening problems: triage, shock, airway and acid-base.', subjects: ['Emergency and Critical Care'], kind: 'Acute Care' },
    { id: 'community', name: 'Community and Public Health', ar: 'صحة المجتمع', desc: 'Prevention, screening, immunisation and care outside the hospital.', subjects: ['Community Health'], kind: 'Public Health' },
    { id: 'practice', name: 'Professional Practice', ar: 'الممارسة المهنية', desc: 'Leadership, ethics and law, and using research evidence in practice.', subjects: ['Nursing Management and Leadership', 'Nursing Ethics and Law', 'Nursing Research and Evidence Based Practice'], kind: 'Professional' },
];
export const SPECS: Spec[] = [...DEFAULT_SPECS, ...db.specialties().map((s) => ({ ...s, custom: true }))];

export const QBYID: Record<string, number> = {};

export const countBy = (t: string) => Q.filter((q) => q.t === t).length;
