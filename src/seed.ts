/* Loading the free fundamentals bank into the database, and reading it back.

   The bank ships with the app (src/data/fundamentals.json) so the free area always has
   something to show. Once the founder signs in, the same file is loaded into
   fundamentals_topics and fundamentals_questions if those tables are still empty, and from
   then on the app reads the bank from the database. */

import bank from './data/fundamentals.json';
import { REMOTE } from './config';
import { setFundamentals } from './fundamentals';
import * as remote from './remote';

type RawBank = { topics: { id: string; label: string; ar?: string }[]; questions: Record<string, unknown>[] };

export async function loadFundamentals(): Promise<boolean> {
    if (!REMOTE) return false;
    const raw = await remote.pullFundamentals();
    if (!raw) return false;
    setFundamentals(raw);
    return true;
}

export async function seedFundamentalsIfEmpty(): Promise<string> {
    if (!REMOTE) return 'local store, nothing to seed';
    const have = await remote.fundamentalsCount();
    if (have > 0) return `${have} questions already in the database`;
    const b = bank as unknown as RawBank;
    const r = await remote.seedFundamentals({ topics: b.topics, questions: b.questions });
    return r.message;
}
