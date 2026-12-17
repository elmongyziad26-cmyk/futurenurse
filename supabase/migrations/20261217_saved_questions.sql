-- Saved questions belong to the account, not to one browser: the student taps Save on a
-- question and it is on their list the next time they open the site on any phone.
--
-- One row per student and question. Row-level security keeps each list to its own owner;
-- there is no policy that lets one student read another's.

create table if not exists public.saved_questions (
    user_id uuid not null references auth.users(id) on delete cascade,
    question_id text not null,
    saved_at timestamptz not null default now(),
    primary key (user_id, question_id)
);

alter table public.saved_questions enable row level security;

drop policy if exists saved_questions_own_read on public.saved_questions;
create policy saved_questions_own_read on public.saved_questions
    for select using (auth.uid() = user_id);

drop policy if exists saved_questions_own_add on public.saved_questions;
create policy saved_questions_own_add on public.saved_questions
    for insert with check (auth.uid() = user_id);

drop policy if exists saved_questions_own_remove on public.saved_questions;
create policy saved_questions_own_remove on public.saved_questions
    for delete using (auth.uid() = user_id);

create index if not exists saved_questions_owner on public.saved_questions (user_id, saved_at desc);

grant select, insert, delete on public.saved_questions to authenticated;
