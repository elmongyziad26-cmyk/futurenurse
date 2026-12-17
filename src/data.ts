import bank from './data/bank.json';
import * as db from './db';

export type BankQ = {
    i: string; t: string; l: string; s: string; o: string[]; k: number; r: string; n: string[];
    as: string; ao: string[]; ar: string; an: string[]; custom?: boolean;
};
export type Topic = { n: string; a: string };

export const BASE = bank.q as unknown as BankQ[];

function build(): BankQ[] {
    const ed = db.edits(); const hid = db.hidden();
    const base = BASE.filter((q) => hid.indexOf(q.i) === -1).map((q) => (ed[q.i] ? ({ ...q, ...ed[q.i] } as BankQ) : q));
    const extra = db.customQ().filter((q) => q.status === 'published').map((q) => ({ ...q, as: q.as || '', ao: q.ao || [], ar: q.ar || '', an: q.an || [], custom: true } as BankQ));
    return [...base, ...extra];
}
export const Q: BankQ[] = build();
export const TOPICS: Topic[] = [...(bank.topics as Topic[]), ...db.customSubjects().filter((s) => (bank.topics as Topic[]).every((t) => t.n !== s.n))];
export const topicAr: Record<string, string> = {};
TOPICS.forEach((t) => { topicAr[t.n] = t.a; });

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
Q.forEach((q, i) => { QBYID[q.i] = i; });

export const countBy = (t: string) => Q.filter((q) => q.t === t).length;
