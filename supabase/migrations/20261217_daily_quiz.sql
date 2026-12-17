-- The daily quiz, its answers, and the board that counts them.
-- The board counts the daily quiz only, over the last seven days, and only students with
-- at least ten answers. A student cannot read another student's answers, so the totals are
-- computed by a function that returns aggregates and nothing else.

create table if not exists public.daily_answers (
    user_id uuid not null references public.profiles (id) on delete cascade,
    day date not null,
    slot int not null check (slot >= 0 and slot < 200),
    question_id text not null,
    ok boolean not null,
    answered_at timestamptz not null default now(),
    primary key (user_id, day, slot)
);
create index if not exists daily_answers_recent_idx on public.daily_answers (answered_at desc);

alter table public.daily_answers enable row level security;

drop policy if exists "own daily answers" on public.daily_answers;
create policy "own daily answers" on public.daily_answers
    for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "daily answers admin read" on public.daily_answers;
create policy "daily answers admin read" on public.daily_answers
    for select using (public.is_admin());

create or replace function public.leaderboard_week()
returns table (user_id uuid, name text, answered int, correct int, pct int, pos int)
language sql
security definer
set search_path = public
as $$
    with totals as (
        select d.user_id as id,
               count(*)::int as answered,
               count(*) filter (where d.ok)::int as correct
        from public.daily_answers d
        where d.answered_at >= now() - interval '7 days'
        group by d.user_id
    ), ranked as (
        select t.id,
               coalesce(nullif(trim(p.first_name || ' ' || p.family_name), ''), 'Student') as name,
               t.answered,
               t.correct,
               round((100.0 * t.correct) / t.answered)::int as pct
        from totals t
        join public.profiles p on p.id = t.id
        where p.role = 'student' and t.answered >= 10
    )
    select r.id, r.name, r.answered, r.correct, r.pct,
           (row_number() over (order by r.pct desc, r.answered desc, r.name asc))::int as pos
    from ranked r
    order by pos;
$$;

revoke all on function public.leaderboard_week() from public;
grant execute on function public.leaderboard_week() to authenticated;
