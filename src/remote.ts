/* The Supabase side of the app.

   Only the publishable key is used here, so every call runs as the signed-in student and
   the database's row level security decides what they can see. Nothing in this file may
   hold a secret key.

   Everything returns plain values in the shapes src/db.ts already uses, so the rest of the
   app does not know which store it is talking to. Calls are wrapped so a network failure
   never throws into the UI: a failed write is reported and the local copy stays. */

import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY, REMOTE } from './config';
import { plainAuthError } from './errors';
import { ADMIN_ROLE } from './flags';
import type { Cert, ExamRec, Note, Pdf, PremiumCode, PremiumRequest, Specialty, User, Video, Visit } from './db';

/* The client library is loaded only when the database is actually used, so the free site
   that runs on the browser store does not carry it. */
let clientPromise: Promise<SupabaseClient> | null = null;
export async function sb(): Promise<SupabaseClient> {
    if (!clientPromise) {
        clientPromise = import('@supabase/supabase-js').then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_KEY, {
            auth: {
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: true,
                /* the implicit flow puts the recovery token in the fragment, which the app can
                   tell apart from a signup confirmation link */
                flowType: 'implicit',
            },
        }));
    }
    return clientPromise;
}

const warn = (what: string, err: unknown) => { try { console.warn(`[remote] ${what}`, err); } catch (_e) { /* ignore */ } };

/* ── mapping a database row to the shape the app already uses ── */
type ProfileRow = {
    id: string; first_name: string; family_name: string; role: string;
    premium: boolean; premium_at: string | null; invite_code: string; created_at: string;
    premium_until?: string | null; premium_source?: string | null;
    must_change_pw?: boolean | null;
};

export function toUser(row: ProfileRow, email = ''): User {
    return {
        id: row.id,
        first: row.first_name || '',
        family: row.family_name || '',
        email,
        salt: '', hash: '',                       // the password lives in Supabase auth, not here
        role: row.role === 'admin' ? ADMIN_ROLE : 'student',
        /* premium stops by itself when the granted period runs out: the flag stays true in
           the row, the end date is what decides. A founder always has it. */
        premium: (!!row.premium && (!row.premium_until || Date.parse(row.premium_until) > Date.now())) || row.role === 'admin',
        code: row.invite_code || '',
        createdAt: row.created_at ? Date.parse(row.created_at) : Date.now(),
        premiumAt: row.premium_at ? Date.parse(row.premium_at) : undefined,
        premiumUntil: row.premium_until ? Date.parse(row.premium_until) : undefined,
        premiumSource: row.premium_source === 'admin' ? 'admin' : row.premium_source === 'code' ? 'code' : undefined,
        /* the founder set a temporary password, so the site asks for one of their own */
        mustChangePw: !!row.must_change_pw,
    };
}

/* ── accounts ───────────────────────────────────────────── */
export async function signUp(first: string, family: string, email: string, pw: string): Promise<{ user?: User; error?: string }> {
    try {
        const { data, error } = await (await sb()).auth.signUp({ email, password: pw, options: { data: { first_name: first, family_name: family } } });
        if (error) return { error: plainAuthError(error, 'signup') };
        if (!data.session) return { error: 'The account was made. Sign in to continue.' };
        const user = await currentProfile();
        return user ? { user } : { error: 'The account was created but its profile is missing.' };
    } catch (e) { warn('signUp', e); return { error: 'Could not reach the server. Try again.' }; }
}

export async function signIn(email: string, pw: string): Promise<{ user?: User; error?: string }> {
    try {
        const { error } = await (await sb()).auth.signInWithPassword({ email, password: pw });
        if (error) return { error: plainAuthError(error, 'signin') };
        const user = await currentProfile();
        return user ? { user } : { error: 'Signed in, but the profile could not be read.' };
    } catch (e) { warn('signIn', e); return { error: 'Could not reach the server. Try again.' }; }
}

export async function signOut(): Promise<void> {
    try { await (await sb()).auth.signOut(); } catch (e) { warn('signOut', e); }
}

export async function sessionEmail(): Promise<string> {
    try { const { data } = await (await sb()).auth.getUser(); return data.user?.email || ''; } catch (_e) { return ''; }
}

/* the signed-in person's profile row, or null */
export async function currentProfile(): Promise<User | null> {
    try {
        const { data: auth } = await (await sb()).auth.getUser();
        if (!auth.user) return null;
        const { data, error } = await (await sb()).from('profiles').select('*').eq('id', auth.user.id).maybeSingle();
        if (error || !data) { warn('currentProfile', error); return null; }
        return toUser(data as ProfileRow, auth.user.email || '');
    } catch (e) { warn('currentProfile', e); return null; }
}

/* ── a forgotten password ───────────────────────────────── */
/* Asks Supabase to send the reset mail. It answers the same way whether or not the address
   has an account, which is deliberate: nobody can use this screen to find out who is
   registered. */
export async function requestReset(email: string): Promise<string | null> {
    try {
        const redirectTo = `${window.location.origin}${window.location.pathname}`;
        const { error } = await (await sb()).auth.resetPasswordForEmail(email.trim(), { redirectTo });
        if (error) return plainAuthError(error, 'reset');
        return null;
    } catch (e) { warn('requestReset', e); return 'Could not reach the server. Try again.'; }
}

export async function setNewPassword(pw: string): Promise<string | null> {
    try {
        const client = await sb();
        const { error } = await client.auth.updateUser({ password: pw });
        if (error) return plainAuthError(error, 'password');
        /* their own password now, so the "set one on the way in" mark comes off */
        try { await client.rpc('password_changed'); } catch (e) { warn('passwordChanged', e); }
        return null;
    } catch (e) { warn('setNewPassword', e); return 'Could not reach the server. Try again.'; }
}

/* Supabase tells us when the site was opened from a recovery link. */
export async function onRecovery(cb: () => void): Promise<void> {
    try {
        const client = await sb();
        client.auth.onAuthStateChange((event) => { if (event === 'PASSWORD_RECOVERY') cb(); });
    } catch (e) { warn('onRecovery', e); }
}

export async function hasSession(): Promise<boolean> {
    try { const { data } = await (await sb()).auth.getSession(); return !!data.session; } catch (_e) { return false; }
}

/* ── progress ───────────────────────────────────────────── */
export async function pullAnswers(uid: string): Promise<{ m: Record<string, '1' | '2'>; c: Record<string, number> }> {
    try {
        const { data, error } = await (await sb()).from('answers').select('question_id,correct,choice').eq('user_id', uid);
        if (error) { warn('pullAnswers', error); return { m: {}, c: {} }; }
        const m: Record<string, '1' | '2'> = {};
        const c: Record<string, number> = {};
        (data || []).forEach((r: { question_id: string; correct: boolean; choice: number | null }) => {
            m[r.question_id] = r.correct ? '1' : '2';
            /* the option they picked, so the card can show their own answer again */
            if (typeof r.choice === 'number') c[r.question_id] = r.choice;
        });
        return { m, c };
    } catch (e) { warn('pullAnswers', e); return { m: {}, c: {} }; }
}

export async function pushAnswer(uid: string, bank: 'fundamentals' | 'premium', questionId: string, ok: boolean, choice?: number): Promise<void> {
    try {
        const row: Record<string, unknown> = { user_id: uid, bank, question_id: questionId, correct: ok, answered_at: new Date().toISOString() };
        if (typeof choice === 'number') row.choice = choice;
        const { error } = await (await sb()).from('answers').upsert(row, { onConflict: 'user_id,bank,question_id' });
        if (error) warn('pushAnswer', error);
    } catch (e) { warn('pushAnswer', e); }
}

/* ── the set the student is in the middle of ──────────────
   Kept against the account, not the device, so it is the same set on any phone. The device
   copy is only what makes a dropped connection painless. */
export type RemoteSet = { key: string; idxs: number[]; picks: Record<string, number>; cur: number; done: boolean; at: number };

export async function pullSet(key: string): Promise<RemoteSet | null> {
    try {
        const { data, error } = await (await sb()).from('quiz_sets').select('key,idxs,picks,cur,done,updated_at').eq('key', key).maybeSingle();
        if (error || !data) { if (error) warn('pullSet', error); return null; }
        const r = data as { key: string; idxs: number[]; picks: Record<string, number>; cur: number; done: boolean; updated_at: string };
        return { key: r.key, idxs: r.idxs || [], picks: r.picks || {}, cur: r.cur || 0, done: !!r.done, at: r.updated_at ? Date.parse(r.updated_at) : 0 };
    } catch (e) { warn('pullSet', e); return null; }
}

export async function pushSet(s: RemoteSet): Promise<void> {
    try {
        const { error } = await (await sb()).from('quiz_sets').upsert({ key: s.key, idxs: s.idxs, picks: s.picks, cur: s.cur, done: s.done, updated_at: new Date(s.at).toISOString() }, { onConflict: 'user_id,key' });
        if (error) warn('pushSet', error);
    } catch (e) { warn('pushSet', e); }
}

/* The days the account answered anything, newest first, for the streak. */
export async function pullAnswerDays(): Promise<string[]> {
    try {
        const { data, error } = await (await sb()).rpc('my_answer_days');
        if (error) { warn('pullAnswerDays', error); return []; }
        return ((data || []) as { day: string }[]).map((r) => String(r.day).slice(0, 10));
    } catch (e) { warn('pullAnswerDays', e); return []; }
}

/* Refresh: the answer for one question is deleted, so it can be answered again. */
export async function clearAnswer(uid: string, bank: 'fundamentals' | 'premium', questionId: string): Promise<void> {
    try {
        const { error } = await (await sb()).from('answers').delete().eq('user_id', uid).eq('bank', bank).eq('question_id', questionId);
        if (error) warn('clearAnswer', error);
    } catch (e) { warn('clearAnswer', e); }
}

export async function pullExams(uid: string): Promise<ExamRec[]> {
    try {
        const { data, error } = await (await sb()).from('exams').select('taken_at,questions,correct,seconds,mode').eq('user_id', uid).order('taken_at');
        if (error) { warn('pullExams', error); return []; }
        return (data || []).map((r: { taken_at: string; questions: number; correct: number; seconds: number; mode: string }) => ({
            d: String(r.taken_at).slice(0, 10), n: r.questions, c: r.correct, sec: r.seconds, mode: r.mode,
        }));
    } catch (e) { warn('pullExams', e); return []; }
}

export async function pushExam(uid: string, rec: ExamRec): Promise<void> {
    try {
        const { error } = await (await sb()).from('exams').insert({ user_id: uid, mode: rec.mode, questions: rec.n, correct: rec.c, seconds: rec.sec });
        if (error) warn('pushExam', error);
    } catch (e) { warn('pushExam', e); }
}

export async function pullCerts(uid: string): Promise<Cert[]> {
    try {
        const { data, error } = await (await sb()).from('certificates').select('id,user_id,name,mode,questions,correct,issued_at').eq('user_id', uid);
        if (error) { warn('pullCerts', error); return []; }
        return (data || []).map((r: { id: string; user_id: string; name: string; mode: string; questions: number; correct: number; issued_at: string }) => ({
            id: r.id, uid: r.user_id, name: r.name, mode: r.mode, c: r.correct, n: r.questions, t: Date.parse(r.issued_at),
        }));
    } catch (e) { warn('pullCerts', e); return []; }
}

export async function pushCert(cert: Cert): Promise<void> {
    try {
        const { error } = await (await sb()).from('certificates').upsert({ id: cert.id, user_id: cert.uid, name: cert.name, mode: cert.mode, questions: cert.n, correct: cert.c }, { onConflict: 'id' });
        if (error) warn('pushCert', error);
    } catch (e) { warn('pushCert', e); }
}

/* ── every student's activity in one read, for the control room lists ── */
export type AllProgress = {
    answers: { userId: string; correct: boolean; at: number }[];
    exams: { userId: string; takenAt: number; correct: number; questions: number }[];
    visits: { userId: string; at: number }[];
    /* people who looked without signing in: the visits table records them with no user id */
    anonymous: number;
};

export async function allProgress(): Promise<AllProgress> {
    const empty: AllProgress = { answers: [], exams: [], visits: [], anonymous: 0 };
    try {
        const client = await sb();
        const [a, e, v, anon] = await Promise.all([
            client.from('answers').select('user_id,correct,answered_at'),
            client.from('exams').select('user_id,taken_at,correct,questions'),
            client.from('visits').select('user_id,at').not('user_id', 'is', null),
            client.from('visits').select('visitor').is('user_id', null),
        ]);
        if (a.error) warn('allProgress answers', a.error);
        if (e.error) warn('allProgress exams', e.error);
        if (v.error) warn('allProgress visits', v.error);
        return {
            answers: (a.data || []).map((r: { user_id: string; correct: boolean; answered_at: string }) => ({ userId: r.user_id, correct: r.correct, at: Date.parse(r.answered_at) })),
            exams: (e.data || []).map((r: { user_id: string; taken_at: string; correct: number; questions: number }) => ({ userId: r.user_id, takenAt: Date.parse(r.taken_at), correct: r.correct, questions: r.questions })),
            visits: (v.data || []).map((r: { user_id: string; at: string }) => ({ userId: r.user_id, at: Date.parse(r.at) })),
            anonymous: new Set((anon.data || []).map((r: { visitor: string }) => r.visitor)).size,
        };
    } catch (err) { warn('allProgress', err); return empty; }
}

/* ── one student's record, for the control room ─────────── */
export type StudentRecord = {
    answers: { bank: string; questionId: string; correct: boolean; choice: number | null; at: number }[];
    exams: { takenAt: number; mode: string; questions: number; correct: number; seconds: number; timed: boolean }[];
    certs: { id: string; name: string; mode: string; questions: number; correct: number; issuedAt: number }[];
    visits: { at: number; path: string }[];
    code: { code: string; usedAt: number | null } | null;
};

export async function studentRecord(uid: string): Promise<StudentRecord> {
    const empty: StudentRecord = { answers: [], exams: [], certs: [], visits: [], code: null };
    try {
        const client = await sb();
        const [a, e, c, v, k] = await Promise.all([
            client.from('answers').select('bank,question_id,correct,choice,answered_at').eq('user_id', uid),
            client.from('exams').select('taken_at,mode,questions,correct,seconds,timed').eq('user_id', uid).order('taken_at'),
            client.from('certificates').select('id,name,mode,questions,correct,issued_at').eq('user_id', uid).order('issued_at'),
            client.from('visits').select('at,path').eq('user_id', uid).order('at'),
            client.from('premium_codes').select('code,used_at').eq('used_by', uid).limit(1),
        ]);
        if (a.error) warn('studentRecord answers', a.error);
        if (e.error) warn('studentRecord exams', e.error);
        if (c.error) warn('studentRecord certs', c.error);
        if (v.error) warn('studentRecord visits', v.error);
        if (k.error) warn('studentRecord code', k.error);
        const row = (k.data || [])[0] as { code: string; used_at: string | null } | undefined;
        return {
            answers: (a.data || []).map((r: { bank: string; question_id: string; correct: boolean; choice: number | null; answered_at: string }) => ({ bank: r.bank, questionId: r.question_id, correct: r.correct, choice: typeof r.choice === 'number' ? r.choice : null, at: Date.parse(r.answered_at) })),
            exams: (e.data || []).map((r: { taken_at: string; mode: string; questions: number; correct: number; seconds: number; timed: boolean }) => ({ takenAt: Date.parse(r.taken_at), mode: r.mode, questions: r.questions, correct: r.correct, seconds: r.seconds, timed: r.timed })),
            certs: (c.data || []).map((r: { id: string; name: string; mode: string; questions: number; correct: number; issued_at: string }) => ({ id: r.id, name: r.name, mode: r.mode, questions: r.questions, correct: r.correct, issuedAt: Date.parse(r.issued_at) })),
            visits: (v.data || []).map((r: { at: string; path: string }) => ({ at: Date.parse(r.at), path: r.path })),
            code: row ? { code: row.code, usedAt: row.used_at ? Date.parse(row.used_at) : null } : null,
        };
    } catch (e) { warn('studentRecord', e); return empty; }
}

/* ── premium codes ──────────────────────────────────────── */
export async function pullCodes(): Promise<PremiumCode[]> {
    try {
        const { data, error } = await (await sb()).from('premium_codes').select('code,created_at,used_by,used_at,revoked');
        if (error) { warn('pullCodes', error); return []; }
        return (data || []).map((r: { code: string; created_at: string; used_by: string | null; used_at: string | null; revoked: boolean | null }) => ({
            code: r.code, createdAt: Date.parse(r.created_at), usedBy: r.used_by || undefined, usedAt: r.used_at ? Date.parse(r.used_at) : undefined, revoked: !!r.revoked,
        }));
    } catch (e) { warn('pullCodes', e); return []; }
}

export async function redeem(code: string): Promise<'ok' | 'invalid' | 'used'> {
    try {
        const { data, error } = await (await sb()).rpc('redeem_premium', { p_code: code.trim().toUpperCase() });
        if (error) { warn('redeem', error); return 'invalid'; }
        const r = String(data || 'invalid');
        return r === 'ok' ? 'ok' : r === 'used' ? 'used' : 'invalid';
    } catch (e) { warn('redeem', e); return 'invalid'; }
}

/* Mark a code dead. The row stays, so the founder can see what happened. Only the founder
   can do this: the database policy on premium_codes allows the update for an admin alone. */
export async function revokeCode(code: string): Promise<boolean> {
    try {
        const { error } = await (await sb()).from('premium_codes').update({ revoked: true }).eq('code', code.trim().toUpperCase());
        if (error) { warn('revokeCode', error); return false; }
        return true;
    } catch (e) { warn('revokeCode', e); return false; }
}

export async function makeCode(note = ''): Promise<string | null> {
    try {
        const { data, error } = await (await sb()).rpc('make_premium_code', { p_note: note || null });
        if (error) { warn('makeCode', error); return null; }
        return typeof data === 'string' ? data : null;
    } catch (e) { warn('makeCode', e); return null; }
}

/* ── premium requests ───────────────────────────────────── */
/* A student asks from the premium page; the founder answers in the control room. The row
   carries the email to reply to and one optional line. Making a code does not close the
   request: the founder closes it after sending, so nothing is lost if he is interrupted. */
type RequestRow = { id: string; user_id: string; email: string; note: string | null; status: string; code: string | null; created_at: string; handled_at: string | null };

const toRequest = (r: RequestRow): PremiumRequest => ({
    id: r.id, userId: r.user_id, email: r.email, note: r.note || '',
    status: r.status === 'done' ? 'done' : 'new', code: r.code || '',
    createdAt: Date.parse(r.created_at), handledAt: r.handled_at ? Date.parse(r.handled_at) : undefined,
});

export async function requestPremium(uid: string, email: string, note: string): Promise<string | null> {
    try {
        const { error } = await (await sb()).from('premium_requests').insert({ user_id: uid, email: email.trim(), note: note.trim() || null });
        if (error) { warn('requestPremium', error); return plainAuthError(error, 'generic'); }
        return null;
    } catch (e) { warn('requestPremium', e); return 'Could not reach the server. Try again.'; }
}

/* The founder's session sees every request; a student's session sees only their own, which
   is what the database policy allows. */
export async function pullPremiumRequests(): Promise<PremiumRequest[]> {
    try {
        const { data, error } = await (await sb()).from('premium_requests').select('id,user_id,email,note,status,code,created_at,handled_at').order('created_at', { ascending: false });
        if (error) { warn('pullPremiumRequests', error); return []; }
        return (data || []).map((r) => toRequest(r as RequestRow));
    } catch (e) { warn('pullPremiumRequests', e); return []; }
}

export async function codeForRequest(id: string): Promise<string | null> {
    try {
        const client = await sb();
        const { data, error } = await client.rpc('make_premium_code', { p_note: 'asked from the premium page' });
        if (error || typeof data !== 'string') { warn('codeForRequest', error); return null; }
        const up = await client.from('premium_requests').update({ code: data }).eq('id', id);
        if (up.error) warn('codeForRequest update', up.error);
        return data;
    } catch (e) { warn('codeForRequest', e); return null; }
}

export async function markRequestDone(id: string): Promise<boolean> {
    try {
        const { error } = await (await sb()).from('premium_requests').update({ status: 'done', handled_at: new Date().toISOString() }).eq('id', id);
        if (error) { warn('markRequestDone', error); return false; }
        return true;
    } catch (e) { warn('markRequestDone', e); return false; }
}

/* ── the founder's student list ─────────────────────────── */
export async function pullProfiles(): Promise<User[]> {
    try {
        const { data, error } = await (await sb()).from('profiles').select('*').order('created_at', { ascending: false });
        if (error) { warn('pullProfiles', error); return []; }
        return (data || []).map((r: ProfileRow) => toUser(r));
    } catch (e) { warn('pullProfiles', e); return []; }
}

/* Grant premium for a fixed period. The end date is worked out on a calendar month, so one
   month from today is the same day next month, not thirty days later. */
export async function grantPremium(uid: string, months = 1): Promise<boolean> {
    try {
        const end = new Date();
        end.setMonth(end.getMonth() + Math.max(1, months));
        const { error } = await (await sb()).rpc('grant_premium', { p_user: uid, p_until: end.toISOString() });
        if (error) { warn('grantPremium', error); return false; }
        return true;
    } catch (e) { warn('grantPremium', e); return false; }
}

export async function revokePremium(uid: string): Promise<boolean> {
    try {
        const { error } = await (await sb()).rpc('revoke_premium', { p_user: uid });
        if (error) { warn('revokePremium', error); return false; }
        return true;
    } catch (e) { warn('revokePremium', e); return false; }
}

/* Delete a student for good. The database does the work: it frees the invitation code
   they used, then removes the account itself, which takes their answers, exams and
   certificates with it. Only the founder can call it. */
export async function deleteStudent(uid: string): Promise<string | null> {
    try {
        const { error } = await (await sb()).rpc('delete_student', { p_user: uid });
        if (error) { warn('deleteStudent', error); return error.message || 'The database refused to delete this account.'; }
        return null;
    } catch (e) { warn('deleteStudent', e); return 'The database could not be reached.'; }
}

/* ── visits ─────────────────────────────────────────────── */
export async function logVisit(visitor: string, path: string, uid: string | null): Promise<void> {
    try {
        const { error } = await (await sb()).from('visits').insert({ visitor, path, user_id: uid });
        if (error) warn('logVisit', error);
    } catch (e) { warn('logVisit', e); }
}

export async function pullVisits(limit = 2000): Promise<Visit[]> {
    try {
        const { data, error } = await (await sb()).from('visits').select('at,visitor,user_id,path').order('at', { ascending: false }).limit(limit);
        if (error) { warn('pullVisits', error); return []; }
        return (data || []).map((r: { at: string; visitor: string; user_id: string | null; path: string }) => ({
            t: Date.parse(r.at), v: r.visitor, u: r.user_id || undefined, p: r.path,
        })).reverse();
    } catch (e) { warn('pullVisits', e); return []; }
}

/* ── the free fundamentals bank ─────────────────────────── */
export async function fundamentalsCount(): Promise<number> {
    try {
        const { count, error } = await (await sb()).from('fundamentals_questions').select('id', { count: 'exact', head: true });
        if (error) { warn('fundamentalsCount', error); return 0; }
        return count || 0;
    } catch (e) { warn('fundamentalsCount', e); return 0; }
}

/* The two tables, in the shape src/fundamentals.ts already reads. */
export async function pullFundamentals(): Promise<{ topics: unknown[]; questions: unknown[] } | null> {
    try {
        const [t, q] = await Promise.all([
            (await sb()).from('fundamentals_topics').select('id,label,label_ar,position').order('position'),
            (await sb()).from('fundamentals_questions').select('id,topic_id,level,stem,options,answer,why,wrongs,explanation_en,explanation_ar,position').order('position'),
        ]);
        if (t.error || q.error) { warn('pullFundamentals', t.error || q.error); return null; }
        if (!q.data || !q.data.length) return null;
        return {
            topics: (t.data || []).map((r: { id: string; label: string; label_ar: string }) => ({ id: r.id, label: r.label, ar: r.label_ar || '' })),
            questions: q.data.map((r: {
                id: string; topic_id: string; level: string; stem: string; options: string[]; answer: number;
                why: string; wrongs: Record<string, string>; explanation_en: string | null; explanation_ar: string | null;
            }) => ({
                id: r.id, topic: r.topic_id, difficulty: r.level, stem: r.stem, options: r.options,
                correct_index: r.answer, why: r.why, wrongs: r.wrongs || {},
                explanation_en: r.explanation_en || '', explanation_ar: r.explanation_ar || '',
            })),
        };
    } catch (e) { warn('pullFundamentals', e); return null; }
}

/* Load the shipped bank into the two tables. Runs with the founder's own session, so the
   admin policies are what allow it. Safe to run twice: everything is an upsert by id. */
export async function seedFundamentals(raw: { topics: { id: string; label: string; ar?: string }[]; questions: Record<string, any>[] }): Promise<{ ok: boolean; message: string }> {
    try {
        const client = await sb();
        const t = await client.from('fundamentals_topics').upsert(
            raw.topics.map((x, i) => ({ id: x.id, label: x.label, label_ar: x.ar || '', position: i + 1 })),
            { onConflict: 'id' },
        );
        if (t.error) return { ok: false, message: `topics: ${t.error.message}` };
        const rows = raw.questions.map((q, i) => ({
            id: String(q.id), topic_id: q.topic, level: q.difficulty, stem: q.stem, options: q.options,
            answer: q.correct_index, why: q.why, wrongs: q.wrongs || {},
            explanation_en: q.explanation_en || null, explanation_ar: q.explanation_ar || null, position: i + 1,
        }));
        for (let i = 0; i < rows.length; i += 100) {
            const batch = rows.slice(i, i + 100);
            const { error } = await client.from('fundamentals_questions').upsert(batch, { onConflict: 'id' });
            if (error) return { ok: false, message: `questions ${i}-${i + batch.length}: ${error.message}` };
        }
        return { ok: true, message: `${raw.topics.length} topics and ${rows.length} questions are in the database.` };
    } catch (e) { warn('seedFundamentals', e); return { ok: false, message: 'Could not reach the database.' }; }
}

/* ── the founder's own content: videos, files, notes, specialties ──
   Reads only for now. Writing these from the control room still goes to the browser
   store, so nothing is half-migrated: see the note in src/db.ts. */
export async function pullVideos(): Promise<Video[]> {
    try {
        const { data, error } = await (await sb()).from('videos').select('*');
        if (error) { warn('pullVideos', error); return []; }
        return (data || []).map((r: { id: string; title: string; description: string; kind: 'link' | 'file'; url: string | null; storage_path: string | null; premium_only: boolean; created_at: string }) => ({
            id: r.id, title: r.title, desc: r.description || '', kind: r.kind, url: r.url || undefined, fileName: r.storage_path || undefined, premium: r.premium_only, t: Date.parse(r.created_at),
        }));
    } catch (e) { warn('pullVideos', e); return []; }
}

export async function pullPdfs(): Promise<Pdf[]> {
    try {
        const { data, error } = await (await sb()).from('pdfs').select('*');
        if (error) { warn('pullPdfs', error); return []; }
        return (data || []).map((r: { id: string; title: string; description: string; subject: string; video_id: string | null; storage_path: string; file_name: string; created_at: string }) => ({
            id: r.id, title: r.title, desc: r.description || '', subject: r.subject || '', video: r.video_id || '', path: r.storage_path, fileName: r.file_name || '', t: Date.parse(r.created_at),
        }));
    } catch (e) { warn('pullPdfs', e); return []; }
}

export async function pullNotes(): Promise<Note[]> {
    try {
        const { data, error } = await (await sb()).from('announcements').select('*');
        if (error) { warn('pullNotes', error); return []; }
        return (data || []).map((r: { id: string; title: string; body: string; premium_only: boolean; created_at: string }) => ({
            id: r.id, title: r.title, body: r.body, premium: r.premium_only, t: Date.parse(r.created_at),
        }));
    } catch (e) { warn('pullNotes', e); return []; }
}

export async function pullSpecialties(): Promise<Specialty[]> {
    try {
        const { data, error } = await (await sb()).from('specialties').select('*');
        if (error) { warn('pullSpecialties', error); return []; }
        return (data || []).map((r: { id: string; name: string; name_ar: string; description: string; subjects: string[] }) => ({
            id: r.id, name: r.name, ar: r.name_ar || '', desc: r.description || '', subjects: r.subjects || [],
        }));
    } catch (e) { warn('pullSpecialties', e); return []; }
}

/* ── one student's own premium record: the plan, and every unlock on it ──
   Read as the signed-in student, so the database decides what comes back: the profile row
   is their own, and premium_codes only returns the code they used. */
export type PremiumRecord = {
    premium: boolean;
    since: number | null;
    until: number | null;
    source: 'code' | 'admin' | null;
    codes: { code: string; usedAt: number }[];
};

export async function myPremiumDetail(): Promise<PremiumRecord | null> {
    try {
        const client = await sb();
        const { data: auth } = await client.auth.getUser();
        const uid = auth.user ? auth.user.id : null;
        if (!uid) return null;
        const [profile, codes] = await Promise.all([
            client.from('profiles').select('premium,premium_at,premium_until,premium_source').eq('id', uid).maybeSingle(),
            client.from('premium_codes').select('code,used_at').eq('used_by', uid).order('used_at', { ascending: false }),
        ]);
        if (profile.error) warn('myPremiumDetail profile', profile.error);
        if (codes.error) warn('myPremiumDetail codes', codes.error);
        const row = profile.data as { premium: boolean; premium_at: string | null; premium_until: string | null; premium_source: string | null } | null;
        const list = (codes.data || []) as { code: string; used_at: string | null }[];
        return {
            premium: !!(row && row.premium),
            since: row && row.premium_at ? Date.parse(row.premium_at) : null,
            until: row && row.premium_until ? Date.parse(row.premium_until) : null,
            source: row && row.premium_source === 'admin' ? 'admin' : row && row.premium_source === 'code' ? 'code' : null,
            codes: list.map((c) => ({ code: c.code, usedAt: c.used_at ? Date.parse(c.used_at) : 0 })),
        };
    } catch (e) { warn('myPremiumDetail', e); return null; }
}

/* ── site settings ──────────────────────────────────────
   Small founder-tuned values, such as how many questions the daily quiz has. The row is
   readable by everyone so a visitor sees the same quiz as the founder set. */
export async function readSetting(key: string): Promise<string | null> {
    try {
        const { data, error } = await (await sb()).from('settings').select('value').eq('key', key).maybeSingle();
        if (error) { warn('readSetting', error); return null; }
        const row = data as { value?: unknown } | null;
        return row && typeof row.value === 'string' ? row.value : null;
    } catch (e) { warn('readSetting', e); return null; }
}

export async function writeSetting(key: string, value: string): Promise<string | null> {
    try {
        const { error } = await (await sb()).from('settings').upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
        if (error) return error.message;
        return null;
    } catch (e) { warn('writeSetting', e); return 'Could not save. Check the connection.'; }
}

/* ── the daily quiz and its board ────────────────────────
   A daily answer is recorded separately from a bank answer: the leaderboard counts the
   daily quiz only, so the two cannot share a row. One row per student, day and slot, so
   answering the same slot twice cannot inflate the count. */
export async function pushDailyAnswer(uid: string, day: string, slot: number, questionId: string, ok: boolean): Promise<void> {
    try {
        const { error } = await (await sb()).from('daily_answers').upsert(
            { user_id: uid, day, slot, question_id: questionId, ok, answered_at: new Date().toISOString() },
            { onConflict: 'user_id,day,slot' },
        );
        if (error) warn('pushDailyAnswer', error);
    } catch (e) { warn('pushDailyAnswer', e); }
}

export type BoardRow = { id: string; name: string; answered: number; correct: number; pct: number; pos: number };

/* The board is computed in the database, because a student cannot read another student's
   answers. The function returns totals only, and only for students who answered at least
   ten questions in the last seven days. */
export async function leaderboardWeek(): Promise<BoardRow[] | null> {
    try {
        const { data, error } = await (await sb()).rpc('leaderboard_week');
        if (error) { warn('leaderboardWeek', error); return null; }
        return ((data || []) as { user_id: string; name: string; answered: number; correct: number; pct: number; pos: number }[])
            .map((r) => ({ id: r.user_id, name: r.name, answered: r.answered, correct: r.correct, pct: r.pct, pos: r.pos }));
    } catch (e) { warn('leaderboardWeek', e); return null; }
}

/* ── live board ──────────────────────────────────────────
   A student cannot read another student's answers, so the board cannot listen to the
   answers table itself. Every change to it pulses one public row instead, and the board
   refetches when that pulse moves. Two students answering at the same moment produce one
   refetch each, and the totals are computed by the database, so neither can overwrite the
   other. */
export async function watchBoard(onChange: () => void): Promise<() => void> {
    if (!REMOTE) return () => undefined;
    try {
        const client = await sb();
        const channel = client.channel('board-pulse')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'board_pulse' }, () => onChange())
            .subscribe();
        return () => { void client.removeChannel(channel); };
    } catch (e) { warn('watchBoard', e); return () => undefined; }
}

/* The student's own week, whether or not they are on the board: answered, right,
   percentage, and their position when they have enough answers to hold one. */
export type MyWeek = { answered: number; correct: number; pct: number; pos: number; ranked: boolean };
export async function myWeek(): Promise<MyWeek | null> {
    try {
        const { data, error } = await (await sb()).rpc('my_week');
        if (error) { warn('myWeek', error); return null; }
        const row = Array.isArray(data) ? data[0] : data;
        if (!row) return { answered: 0, correct: 0, pct: 0, pos: 0, ranked: false };
        return { answered: row.answered || 0, correct: row.correct || 0, pct: row.pct || 0, pos: row.pos || 0, ranked: !!row.ranked };
    } catch (e) { warn('myWeek', e); return null; }
}

/* ── the chat: the help panel is also the message box ──────
   Every student sees their own questions and answers plus the messages that belong to
   everyone (a broadcast from the founder, the automatic quiz announcement). Unread is
   counted from the last time they opened the chat. */
export type ChatTurn = { id: string; me: boolean; body: string; at: number; kind: string; helpId?: string; mediaPath?: string; mediaKind?: string; mediaName?: string; deliveredAt?: number; seenAt?: number };

export async function pullChat(uid: string): Promise<{ turns: ChatTurn[]; lastRead: number } | null> {
    try {
        const client = await sb();
        const { data, error } = await client.from('chat_messages')
            .select('id,direction,kind,body,meta,created_at,media_path,media_kind,media_name')
            .or(`user_id.eq.${uid},user_id.is.null`)
            .order('created_at', { ascending: false })
            .limit(300);
        if (error) { warn('pullChat', error); return null; }
        const read = await client.from('chat_reads').select('last_read_at').eq('user_id', uid).maybeSingle();
        const lastRead = read.data && read.data.last_read_at ? Date.parse(read.data.last_read_at) : 0;
        const turns = (data || []).slice().reverse().map((r: { id: number; direction: string; kind: string; body: string; meta: { helpId?: string } | null; created_at: string; media_path: string | null; media_kind: string | null; media_name: string | null }) => ({
            id: String(r.id), me: r.direction === 'out', body: r.body, at: Date.parse(r.created_at), kind: r.kind, helpId: r.meta && r.meta.helpId ? r.meta.helpId : undefined,
            mediaPath: r.media_path || undefined, mediaKind: r.media_kind || undefined, mediaName: r.media_name || undefined,
        }));
        return { turns, lastRead };
    } catch (e) { warn('pullChat', e); return null; }
}

export async function pushChat(uid: string, direction: 'in' | 'out', kind: string, body: string, helpId?: string): Promise<void> {
    try {
        const row: Record<string, unknown> = { user_id: uid, direction, kind, body };
        if (helpId) row.meta = { helpId };
        const { error } = await (await sb()).from('chat_messages').insert(row);
        if (error) warn('pushChat', error);
    } catch (e) { warn('pushChat', e); }
}

export async function markChatRead(uid: string): Promise<void> {
    try {
        const { error } = await (await sb()).from('chat_reads').upsert({ user_id: uid, last_read_at: new Date().toISOString() }, { onConflict: 'user_id' });
        if (error) warn('markChatRead', error);
    } catch (e) { warn('markChatRead', e); }
}

export async function sendBroadcast(body: string): Promise<string | null> {
    try {
        const { error } = await (await sb()).from('chat_messages').insert({ user_id: null, direction: 'in', kind: 'broadcast', body });
        if (error) return error.message;
        return null;
    } catch (e) { warn('sendBroadcast', e); return 'Could not send.'; }
}

export async function pullBroadcasts(): Promise<{ id: string; body: string; at: number }[] | null> {
    try {
        const { data, error } = await (await sb()).from('chat_messages')
            .select('id,body,created_at')
            .is('user_id', null)
            .eq('kind', 'broadcast')
            .order('created_at', { ascending: false })
            .limit(20);
        if (error) { warn('pullBroadcasts', error); return null; }
        return (data || []).map((r: { id: number; body: string; created_at: string }) => ({ id: String(r.id), body: r.body, at: Date.parse(r.created_at) }));
    } catch (e) { warn('pullBroadcasts', e); return null; }
}

export async function watchChat(onChange: () => void): Promise<() => void> {
    if (!REMOTE) return () => undefined;
    try {
        const client = await sb();
        const channel = client.channel('chat-watch')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, () => onChange())
            .subscribe();
        return () => { void client.removeChannel(channel); };
    } catch (e) { warn('watchChat', e); return () => undefined; }
}

/* ── push subscriptions ───────────────────────────────────
   The browser makes the subscription; this stores it on the student's account so the
   sender can reach that browser. The public key comes from a view the site may read; the
   private half never leaves the server. */
export async function pushPublicKey(): Promise<string | null> {
    try {
        const { data, error } = await (await sb()).from('push_public_key').select('public_key').maybeSingle();
        if (error) { warn('pushPublicKey', error); return null; }
        return data && data.public_key ? String(data.public_key) : null;
    } catch (e) { warn('pushPublicKey', e); return null; }
}

export async function savePushSubscription(uid: string, sub: { endpoint: string; p256dh: string; auth: string }): Promise<string | null> {
    try {
        const { error } = await (await sb()).from('push_subscriptions').upsert(
            { user_id: uid, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
            { onConflict: 'endpoint' },
        );
        if (error) return error.message;
        return null;
    } catch (e) { warn('savePushSubscription', e); return 'Could not save the subscription.'; }
}

export async function removePushSubscription(uid: string): Promise<void> {
    try {
        const { error } = await (await sb()).from('push_subscriptions').delete().eq('user_id', uid);
        if (error) warn('removePushSubscription', error);
    } catch (e) { warn('removePushSubscription', e); }
}

/* ── the founder's student list ──────────────────────────
   A profile row has no email (that lives on the auth record) and may have no name, so the
   control room reads this one call instead: names, emails and the week's numbers together,
   in the same order as the board. Admin only, checked in the database. */
export type AdminStudent = { id: string; firstName: string; familyName: string; email: string; premium: boolean; premiumUntil: number | null; createdAt: number; answered7: number; correct7: number; lastActive: number };

/* ── the founder's desk: one message, and a prize ─────────
   A message from the control room lands in that student's own chat, the same panel as the
   broadcasts and the daily quiz announcement. The database lets an admin write a row for
   someone else, and the insert is what the push sender listens to. */
export async function sendToStudent(uid: string, body: string, kind: 'founder' | 'prize' = 'founder'): Promise<string | null> {
    try {
        const text = body.trim();
        if (!text) return 'Write something first.';
        const { error } = await (await sb()).from('chat_messages').insert({ user_id: uid, direction: 'in', kind, body: text });
        if (error) return error.message;
        return null;
    } catch (e) { warn('sendToStudent', e); return 'Could not send.'; }
}

/* ── "forgotten your password" ────────────────────────────
   No mail is sent. The request is filed and the founder answers it from the control room
   with a one-time link he sends himself. The answer here is the same sentence whether or not
   the address has an account, so this screen cannot be used to find out who is registered. */
export async function requestResetLink(email: string, waiter?: string): Promise<void> {
    try {
        await (await sb()).rpc('request_password_reset', { p_email: email.trim(), p_waiter: waiter || null });
    } catch (e) { warn('requestResetLink', e); }
}

/* The waiting page asks for its link; the answer is the token, once. */
export async function claimPasswordLink(waiter: string): Promise<string | null> {
    try {
        const { data, error } = await (await sb()).rpc('claim_password_link', { p_waiter: waiter });
        if (error) { warn('claimPasswordLink', error); return null; }
        return data ? String(data) : null;
    } catch (e) { warn('claimPasswordLink', e); return null; }
}

export type ResetRequest = { id: number; email: string; name: string; uid: string | null; waiter: string | null; at: number; handledAt: number | null };

export async function adminResetRequests(): Promise<ResetRequest[]> {
    try {
        const { data, error } = await (await sb()).rpc('admin_password_requests');
        if (error) { warn('adminResetRequests', error); return []; }
        return ((data || []) as { id: number; email: string; name: string; user_id: string | null; waiter: string | null; created_at: string; handled_at: string | null }[]).map((r) => ({
            id: r.id, email: r.email || '', name: r.name || '', uid: r.user_id || null, waiter: r.waiter || null,
            at: r.created_at ? Date.parse(r.created_at) : Date.now(),
            handledAt: r.handled_at ? Date.parse(r.handled_at) : null,
        }));
    } catch (e) { warn('adminResetRequests', e); return []; }
}

export async function closeResetRequest(id: number, dismiss = false): Promise<boolean> {
    try {
        const { error } = await (await sb()).rpc('admin_request_done', { p_id: id, p_dismiss: dismiss });
        if (error) { warn('closeResetRequest', error); return false; }
        return true;
    } catch (e) { warn('closeResetRequest', e); return false; }
}

/* ── a one-time set-password link ─────────────────────────
   For when mail cannot be sent: the founder makes a link for one account and sends it
   himself. The student opens it and chooses their own password; the link works once. */
export async function makePasswordLink(uid: string, hours = 24, waiter?: string | null): Promise<string | null> {
    try {
        const { data, error } = await (await sb()).rpc('admin_password_link', { p_uid: uid, p_hours: hours, p_waiter: waiter || null });
        if (error) { warn('makePasswordLink', error); return null; }
        return data ? String(data) : null;
    } catch (e) { warn('makePasswordLink', e); return null; }
}

/* The visitor's side, no session needed. 'ok' | 'bad' | 'short'. */
export async function redeemPasswordLink(token: string, password: string): Promise<'ok' | 'bad' | 'short'> {
    try {
        const { data, error } = await (await sb()).rpc('redeem_password_link', { p_token: token, p_password: password });
        if (error) { warn('redeemPasswordLink', error); return 'bad'; }
        const r = String(data || 'bad');
        return r === 'ok' ? 'ok' : r === 'short' ? 'short' : 'bad';
    } catch (e) { warn('redeemPasswordLink', e); return 'bad'; }
}

/* ── passwords ────────────────────────────────────────────
   A forgotten password is replaced, never read: only a hash is stored and nothing in this
   app can turn it back into words. Two ways out, both from the control room.
   1. A reset link by email, so the student sets their own password.
   2. A temporary password the founder types and reads back to the student. */
export async function emailResetLink(email: string): Promise<string | null> {
    try {
        const where = window.location.origin + window.location.pathname;
        const { error } = await (await sb()).auth.resetPasswordForEmail(email, { redirectTo: where });
        if (error) return error.message;
        return null;
    } catch (e) { warn('emailResetLink', e); return 'Could not send the link.'; }
}

export async function setTempPassword(uid: string, password: string): Promise<string | null> {
    try {
        const { error } = await (await sb()).rpc('admin_set_password', { p_uid: uid, p_password: password });
        if (error) return error.message;
        return null;
    } catch (e) { warn('setTempPassword', e); return 'Could not set the password.'; }
}

/* The student's side of the ticks: the chat has loaded the message, and the chat is open
   with it on screen. Nothing is shown to the student. */
export async function markDelivered(): Promise<void> {
    try { await (await sb()).rpc('chat_mark_delivered'); } catch (e) { warn('markDelivered', e); }
}
export async function markSeen(): Promise<void> {
    try { await (await sb()).rpc('chat_mark_seen'); } catch (e) { warn('markSeen', e); }
}

/* The founder's conversation list: every registered student, newest message first. */
export type AdminThread = { uid: string; name: string; email: string; lastBody: string; lastAt: number | null; lastDir: string; unread: number };

export async function adminThreads(): Promise<AdminThread[]> {
    try {
        const { data, error } = await (await sb()).rpc('admin_threads');
        if (error) { warn('adminThreads', error); return []; }
        return ((data || []) as { user_id: string; name: string; email: string; last_body: string; last_at: string | null; last_dir: string; unread: number }[]).map((r) => ({
            uid: r.user_id, name: r.name || r.email || 'Student', email: r.email || '',
            lastBody: r.last_body || '', lastAt: r.last_at ? Date.parse(r.last_at) : null,
            lastDir: r.last_dir || '', unread: r.unread || 0,
        }));
    } catch (e) { warn('adminThreads', e); return []; }
}

/* The founder's side of one conversation: the same rows, read the other way round, so a
   message he sent shows on the right and the student's answer on the left. Broadcasts are
   left out: this is the private thread with one person. */
export async function pullThread(uid: string): Promise<ChatTurn[]> {
    try {
        const { data, error } = await (await sb()).from('chat_messages')
            .select('id,direction,kind,body,meta,created_at,media_path,media_kind,media_name,delivered_at,seen_at')
            .eq('user_id', uid)
            .order('created_at', { ascending: true })
            .limit(400);
        if (error) { warn('pullThread', error); return []; }
        return ((data || []) as { id: number; direction: string; kind: string; body: string; meta: { helpId?: string } | null; created_at: string; media_path: string | null; media_kind: string | null; media_name: string | null }[]).map((r) => ({
            id: String(r.id), me: r.direction === 'in', body: r.body, at: Date.parse(r.created_at), kind: r.kind,
            helpId: r.meta && r.meta.helpId ? r.meta.helpId : undefined,
            mediaPath: r.media_path || undefined, mediaKind: r.media_kind || undefined, mediaName: r.media_name || undefined,
            deliveredAt: (r as { delivered_at?: string | null }).delivered_at ? Date.parse(String((r as { delivered_at?: string | null }).delivered_at)) : undefined,
            seenAt: (r as { seen_at?: string | null }).seen_at ? Date.parse(String((r as { seen_at?: string | null }).seen_at)) : undefined,
        }));
    } catch (e) { warn('pullThread', e); return []; }
}

/* ── media in the conversation ────────────────────────────
   A voice note, a picture or a file goes to the private bucket under the student's own
   folder. Nothing is public: the student can read their own folder and the founder can read
   all of it, and a link to look at one is signed and short-lived. */
export async function uploadChatMedia(uid: string, file: File): Promise<{ path?: string; kind?: string; problem?: string }> {
    try {
        const kind = file.type.startsWith('audio') ? 'voice' : file.type.startsWith('image') ? 'image' : 'file';
        const clean = file.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(-60) || 'file';
        const path = `${uid}/${Date.now()}-${clean}`;
        const { error } = await (await sb()).storage.from('chat-media').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
        if (error) return { problem: error.message };
        return { path, kind };
    } catch (e) { warn('uploadChatMedia', e); return { problem: 'Could not upload that.' }; }
}

export async function chatMediaUrl(path: string): Promise<string | null> {
    try {
        const { data, error } = await (await sb()).storage.from('chat-media').createSignedUrl(path, 3600);
        if (error) { warn('chatMediaUrl', error); return null; }
        return data && data.signedUrl ? data.signedUrl : null;
    } catch (e) { warn('chatMediaUrl', e); return null; }
}

export async function sendToStudentMedia(uid: string, kind: string, body: string, media: { path: string; kind: string; name: string }): Promise<string | null> {
    try {
        const { error } = await (await sb()).from('chat_messages').insert({
            user_id: uid, direction: 'in', kind, body: body || '', media_path: media.path, media_kind: media.kind, media_name: media.name,
        });
        if (error) return error.message;
        return null;
    } catch (e) { warn('sendToStudentMedia', e); return 'Could not send.'; }
}

/* who is waiting on an answer: messages the student sent that the founder has not opened */
export async function adminUnreadThreads(): Promise<Record<string, number>> {
    try {
        const { data, error } = await (await sb()).rpc('admin_unread_threads');
        if (error) { warn('adminUnreadThreads', error); return {}; }
        const out: Record<string, number> = {};
        ((data || []) as { user_id: string; unread: number }[]).forEach((r) => { out[r.user_id] = r.unread; });
        return out;
    } catch (e) { warn('adminUnreadThreads', e); return {}; }
}

export async function markThreadRead(uid: string): Promise<void> {
    try { await (await sb()).rpc('admin_mark_thread_read', { p_uid: uid }); } catch (e) { warn('markThreadRead', e); }
}

/* A prize is days of premium plus the same news in the chat as a badge, in one call in the
   database, so the days and the message can never come apart. Returns the last day. */
export async function givePrize(uid: string, days: number, note: string): Promise<{ until: string | null; problem: string | null }> {
    try {
        const { data, error } = await (await sb()).rpc('admin_give_prize', { p_uid: uid, p_days: days, p_note: note });
        if (error) return { until: null, problem: error.message };
        return { until: data ? String(data) : null, problem: null };
    } catch (e) { warn('givePrize', e); return { until: null, problem: 'Could not give the prize.' }; }
}

/* The daily quiz answers of one student, so the founder sees what they got wrong there too.
   Admin only, checked in the database. */
export async function studentDailyAnswers(uid: string): Promise<{ questionId: string; ok: boolean; day: string }[]> {
    try {
        const { data, error } = await (await sb()).from('daily_answers').select('question_id,ok,day').eq('user_id', uid).order('answered_at', { ascending: false }).limit(200);
        if (error) { warn('studentDailyAnswers', error); return []; }
        return (data || []).map((r: { question_id: string; ok: boolean; day: string }) => ({ questionId: r.question_id, ok: r.ok, day: r.day }));
    } catch (e) { warn('studentDailyAnswers', e); return []; }
}

export async function pullStudents(): Promise<AdminStudent[] | null> {
    try {
        const { data, error } = await (await sb()).rpc('admin_students');
        if (error) { warn('pullStudents', error); return null; }
        return ((data || []) as { id: string; first_name: string; family_name: string; email: string; premium: boolean; premium_until: string | null; created_at: string; answered7: number; correct7: number; last_active: string | null }[]).map((r) => ({
            id: r.id,
            firstName: r.first_name || '',
            familyName: r.family_name || '',
            email: r.email || '',
            premium: !!r.premium,
            premiumUntil: r.premium_until ? Date.parse(r.premium_until) : null,
            createdAt: r.created_at ? Date.parse(r.created_at) : Date.now(),
            answered7: r.answered7 || 0,
            correct7: r.correct7 || 0,
            lastActive: r.last_active ? Date.parse(r.last_active) : 0,
        }));
    } catch (e) { warn('pullStudents', e); return null; }
}

/* ── saved questions ──────────────────────────────────────
   One row per student and question, read back newest first so the list opens in the order it
   was built. A failed write is reported and the device copy keeps the tap from being lost. */
export async function pullSaved(): Promise<string[] | null> {
    try {
        const { data, error } = await (await sb()).from('saved_questions').select('question_id').order('saved_at', { ascending: false });
        if (error || !data) { if (error) warn('pullSaved', error); return null; }
        return (data as { question_id: string }[]).map((r) => r.question_id).filter((id) => typeof id === 'string');
    } catch (e) { warn('pullSaved', e); return null; }
}

export async function pushSaved(uid: string, id: string, on: boolean): Promise<void> {
    try {
        const s = await sb();
        if (on) {
            const { error } = await s.from('saved_questions').upsert({ user_id: uid, question_id: id }, { onConflict: 'user_id,question_id' });
            if (error) warn('pushSaved', error);
        } else {
            const { error } = await s.from('saved_questions').delete().eq('user_id', uid).eq('question_id', id);
            if (error) warn('pushSaved', error);
        }
    } catch (e) { warn('pushSaved', e); }
}
