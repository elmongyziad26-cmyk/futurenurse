/* Display order for the answer options.

   The bank stores every question with its options in a fixed order and the correct
   answer at a fixed index (q.k). A student who works through the site learns that
   pattern, so the order is scrambled when a question is drawn, never in the data.
   Answers are still recorded as the original index, so scoring, saved answers and
   the reason attached to each option all stay correct.

   The order comes from a seed string: the same question with the same seed always
   gives the same order (an exam and its review agree), a fresh seed gives a new one. */

function hash(s: string): number {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i += 1) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

/* A new seed for one showing of one question. */
export function newSeed(): string {
    return `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

/* A permutation of 0..n-1 for this question and seed. */
export function orderFor(id: string, seed: string, n: number): number[] {
    const out: number[] = [];
    for (let i = 0; i < n; i += 1) out.push(i);
    let x = hash(`${id}|${seed}`) || 0x9e3779b9;
    for (let i = n - 1; i > 0; i -= 1) {
        x ^= x << 13; x >>>= 0;
        x ^= x >>> 17;
        x ^= x << 5; x >>>= 0;
        const j = x % (i + 1);
        const t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
}
