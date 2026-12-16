/* One place that turns a backend error into words a student can read.

   Supabase answers with technical text: "email rate limit exceeded", "Invalid login
   credentials", "Unable to validate email address: invalid format". None of that may
   reach a screen. Every auth call passes its error through plainAuthError(), which
   matches the message against the list below and returns a plain sentence. The raw
   text is never shown; it only goes to the console for us. */

export type AuthErrorKind = 'signup' | 'signin' | 'reset' | 'password' | 'generic';

/* What to say when nothing in the list matches. Each screen gets its own fallback, so a
   student never sees a message about a step they are not on. */
const FALLBACK: Record<AuthErrorKind, string> = {
    signup: 'Could not create the account just now. Try again in a moment.',
    signin: 'Wrong email or password.',
    reset: 'Could not send the email just now. Try again in a moment.',
    password: 'Could not save the new password. Try again in a moment.',
    generic: 'Something went wrong. Try again in a moment.',
};

/* Order matters: the first match wins. */
const RULES: { when: RegExp; say: string }[] = [
    { when: /rate limit|too many|over_email_send_rate|over_request_rate|for security purposes/, say: 'Too many tries just now. Wait a minute and try again.' },
    { when: /already registered|already been registered|user already exists|email exists/, say: 'That email already has an account. Sign in instead.' },
    { when: /invalid login credentials|wrong password|invalid password/, say: 'Wrong email or password.' },
    { when: /user not found/, say: 'Wrong email or password.' },
    { when: /unable to validate email|invalid format|invalid email|email address .*invalid/, say: 'That does not look like an email address.' },
    { when: /not confirmed/, say: 'Confirm your email first, then sign in.' },
    { when: /weak password|password should be at least|password is too short|too short/, say: 'That password is too short. Use at least 8 characters.' },
    { when: /same password|should be different/, say: 'That is the password you already had. Choose a new one.' },
    { when: /expired|invalid.*token|jwt/, say: 'This link has expired or was already used. Ask for a new one.' },
    { when: /signups? not allowed|signup.*disabled|signups are disabled/, say: 'New accounts are closed just now. Try again later.' },
    { when: /provider is not enabled/, say: 'That sign-in method is not available.' },
    { when: /failed to fetch|network|timeout|offline/, say: 'Could not reach the server. Try again.' },
];

/* Takes the error object or its message. Anything unrecognised becomes the fallback for
   the screen that asked, so a new backend message can never surface as-is. */
export function plainAuthError(err: unknown, kind: AuthErrorKind = 'generic'): string {
    let raw = '';
    if (typeof err === 'string') raw = err;
    else if (err && typeof err === 'object' && 'message' in err) raw = String((err as { message?: unknown }).message || '');
    const m = raw.toLowerCase();
    if (m) {
        for (const rule of RULES) if (rule.when.test(m)) return rule.say;
        /* keep the original for whoever is debugging; it never goes on screen */
        try { console.warn('[auth]', raw); } catch (_e) { /* ignore */ }
    }
    return FALLBACK[kind];
}
