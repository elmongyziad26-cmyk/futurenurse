-- The help panel becomes the student's message box: their own questions and the answers,
-- plus the messages the founder sends and the automatic quiz announcement. One row per
-- message; a broadcast has no user_id, so it is one row for everyone and unread is counted
-- from the last time that student opened the chat.

create table if not exists public.chat_messages (
    id bigserial primary key,
    user_id uuid references public.profiles (id) on delete cascade,   -- null = everyone
    direction text not null check (direction in ('in', 'out')),        -- in = to the student
    kind text not null default 'help' check (kind in ('help', 'broadcast', 'quiz')),
    body text not null,
    meta jsonb,
    created_at timestamptz not null default now()
);
create index if not exists chat_messages_user_idx on public.chat_messages (user_id, created_at);
create index if not exists chat_messages_broadcast_idx on public.chat_messages (created_at) where user_id is null;

create table if not exists public.chat_reads (
    user_id uuid primary key references public.profiles (id) on delete cascade,
    last_read_at timestamptz not null default now()
);

alter table public.chat_messages enable row level security;
alter table public.chat_reads enable row level security;

drop policy if exists "own chat read" on public.chat_messages;
create policy "own chat read" on public.chat_messages
    for select using (user_id = auth.uid() or user_id is null or public.is_admin());

drop policy if exists "own chat write" on public.chat_messages;
create policy "own chat write" on public.chat_messages
    for insert with check (user_id = auth.uid() and direction = 'out');

drop policy if exists "admin chat write" on public.chat_messages;
create policy "admin chat write" on public.chat_messages
    for insert with check (public.is_admin());

drop policy if exists "own read mark" on public.chat_reads;
create policy "own read mark" on public.chat_reads
    for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "admin reads" on public.chat_reads;
create policy "admin reads" on public.chat_reads
    for select using (public.is_admin());

do $$
begin
    if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_messages'
    ) then
        alter publication supabase_realtime add table public.chat_messages;
    end if;
end $$;
