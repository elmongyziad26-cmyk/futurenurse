-- A student's own last seven days, whether or not they have enough answers to hold a place
-- on the board. The free progress page shows these numbers, so the board is not the only
-- place a free student can see where they stand.

create or replace function public.my_week()
returns table (answered int, correct int, pct int, pos int, ranked boolean)
language sql
security definer
set search_path = public
as $$
    with mine as (
        select count(*)::int as answered,
               count(*) filter (where ok)::int as correct
        from public.daily_answers
        where user_id = auth.uid()
          and answered_at >= now() - interval '7 days'
    ), mypct as (
        select m.answered, m.correct,
               case when m.answered > 0 then round((100.0 * m.correct) / m.answered)::int else 0 end as pct
        from mine m
    )
    select p.answered, p.correct, p.pct,
           case when p.answered >= 10 then (
               select (count(*) + 1)::int from public.leaderboard_week() r
               where r.pct > p.pct or (r.pct = p.pct and r.answered > p.answered)
           ) else 0 end as pos,
           p.answered >= 10 as ranked
    from mypct p;
$$;

revoke all on function public.my_week() from public;
grant execute on function public.my_week() to authenticated;
