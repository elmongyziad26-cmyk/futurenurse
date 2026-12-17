-- The set a student is in the middle of, and the days they answered, both against the
-- account rather than the device. Opening the site on another phone picks up the same
-- question, and the streak is the account's own record.

create table if not exists public.quiz_sets (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null,
  idxs int[] not null default '{}',
  picks jsonb not null default '{}'::jsonb,
  cur int not null default 0,
  done boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table public.quiz_sets enable row level security;

drop policy if exists "own set read" on public.quiz_sets;
create policy "own set read" on public.quiz_sets for select to authenticated using (auth.uid() = user_id);
drop policy if exists "own set write" on public.quiz_sets;
create policy "own set write" on public.quiz_sets for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "own set update" on public.quiz_sets;
create policy "own set update" on public.quiz_sets for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "own set delete" on public.quiz_sets;
create policy "own set delete" on public.quiz_sets for delete to authenticated using (auth.uid() = user_id);

grant select, insert, update, delete on public.quiz_sets to authenticated;

create or replace function public.my_answer_days()
returns table (day date)
language sql
security definer
set search_path = public
as $$
  select distinct (a.answered_at at time zone 'UTC')::date as day
    from public.answers a
   where a.user_id = auth.uid()
   order by 1 desc
   limit 400;
$$;
grant execute on function public.my_answer_days() to authenticated;
