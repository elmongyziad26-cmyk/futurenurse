-- The live board. A student cannot read another student's answers, so the board listens to
-- one public row that every change to the answers table moves. No answer data crosses, only
-- the fact that something changed; the totals still come from leaderboard_week().

create table if not exists public.board_pulse (
    id int primary key,
    at timestamptz not null default now()
);
insert into public.board_pulse (id, at) values (1, now()) on conflict (id) do nothing;

alter table public.board_pulse enable row level security;
drop policy if exists "pulse read" on public.board_pulse;
create policy "pulse read" on public.board_pulse for select using (true);

create or replace function public.pulse_board()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    update public.board_pulse set at = now() where id = 1;
    return null;
end;
$$;

drop trigger if exists daily_answers_pulse on public.daily_answers;
create trigger daily_answers_pulse
    after insert or update or delete on public.daily_answers
    for each statement execute function public.pulse_board();

-- realtime has to be told which table to watch
do $$
begin
    if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'board_pulse'
    ) then
        alter publication supabase_realtime add table public.board_pulse;
    end if;
end $$;
