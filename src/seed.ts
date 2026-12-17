/* Loading the free fundamentals bank into the database, and reading it back.

   The bank ships with the app (src/data/fundamentals.json) so the free area always has
   something to show. Once the founder signs in, the same file is loaded into
   fundamentals_topics and fundamentals_questions if those tables are still empty, and from
   then on the app reads the bank from the database. */

import { REMOTE } from './config';
import { setFundamentals, loadBundled } from './fundamentals';
import * as remote from './remote';

type RawBank = { topics: { id: string; label: string; ar?: string }[]; questions: Record<string, unknown>[] };

/* Whatever happens to the database call, the free area ends up with questions:
   the bundled file is the safety net, and it is fetched only when it is needed. */
export async function loadFundamentals(): Promise<boolean> {
    if (!REMOTE) { await loadBundled(); return false; }
    try {
        const raw = await remote.pullFundamentals();
        if (!raw) { await loadBundled(); return false; }
        setFundamentals(raw);
        return true;
    } catch (_e) {
        await loadBundled();
        return false;
    }
}

async function bundledBank(): Promise<RawBank> {
    const res = await fetch(new URL('data/fundamentals.json', document.baseURI).href, { cache: 'force-cache' });
    if (!res.ok) throw new Error('fundamentals ' + res.status);
    return await res.json() as RawBank;
}

export async function seedFundamentalsIfEmpty(): Promise<string> {
    if (!REMOTE) return 'local store, nothing to seed';
    const have = await remote.fundamentalsCount();
    if (have > 0) return `${have} questions already in the database`;
    const b = await bundledBank();
    const r = await remote.seedFundamentals({ topics: b.topics, questions: b.questions });
    return r.message;
}
