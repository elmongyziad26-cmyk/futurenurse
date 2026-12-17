-- Site settings the founder tunes from the control room, and the one row the daily quiz reads.
-- Safe to run on the live project: it adds an empty table with public read and admin write.
-- The deployed site does not read it until the quiz build ships, and falls back to ten before then.

create table if not exists public.settings (
    key text primary key,
    value text not null,
    updated_at timestamptz not null default now()
);

alter table public.settings enable row level security;

drop policy if exists "settings read" on public.settings;
create policy "settings read" on public.settings for select using (true);

drop policy if exists "admin settings" on public.settings;
create policy "admin settings" on public.settings for all using (public.is_admin()) with check (public.is_admin());

insert into public.settings (key, value)
values ('daily_quiz_count', '10')
on conflict (key) do nothing;
