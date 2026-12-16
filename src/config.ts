/* Where accounts, progress and content live.

   The publishable key is meant to be public: it ships in the browser bundle, and every
   privileged action is governed by the row level security rules in supabase/schema.sql.
   A secret or service key must never appear in this file or anywhere else in the build:
   Supabase refuses it from a browser, and it would hand every visitor the whole database.

   BACKEND decides where the app reads and writes:
     'local'   the development store in this browser (what is live today)
     'remote'  the Supabase project above
   Flipping it is the switch. Nothing else in the app changes. */
export const SUPABASE_URL = 'https://krdvzuoetinyxkxbdpgl.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_63u4hsy6QGaECqG1V6UPPA_XNeMcdmW';

export const BACKEND = 'remote' as 'local' | 'remote';

export const REMOTE = (BACKEND as string) === 'remote';
