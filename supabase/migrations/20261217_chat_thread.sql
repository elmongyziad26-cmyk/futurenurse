-- A real conversation between the founder and one student.
--
-- The same chat_messages table the student already sees, so a message he writes from the
-- control room lands in that student's own chat with the bot. Media goes to a private
-- storage bucket: a student may read their own folder, the founder may read all of it, and
-- nothing is ever public.
--
-- Direction: 'in' is a message to the student, 'out' is a message from the student.

alter table public.chat_messages add column if not exists media_path text;
alter table public.chat_messages add column if not exists media_kind text;
alter table public.chat_messages add column if not exists media_name text;

-- what the founder has read, per student
create table if not exists public.chat_founder_reads (
    user_id uuid primary key references public.profiles (id) on delete cascade,
    last_read_at timestamptz not null default now()
);
alter table public.chat_founder_reads enable row level security;
drop policy if exists "admin founder reads" on public.chat_founder_reads;
create policy "admin founder reads" on public.chat_founder_reads
    for all using (public.is_admin()) with check (public.is_admin());

-- the private bucket for voice notes, pictures and files
insert into storage.buckets (id, name, public)
values ('chat-media', 'chat-media', false)
on conflict (id) do nothing;

drop policy if exists "own chat media read" on storage.objects;
create policy "own chat media read" on storage.objects
    for select using (
        bucket_id = 'chat-media'
        and (
            public.is_admin()
            or (storage.foldername(name))[1] = auth.uid()::text
        )
    );

drop policy if exists "own chat media write" on storage.objects;
create policy "own chat media write" on storage.objects
    for insert with check (
        bucket_id = 'chat-media'
        and (
            public.is_admin()
            or (storage.foldername(name))[1] = auth.uid()::text
        )
    );

-- how many messages each student has sent that the founder has not opened yet
create or replace function public.admin_unread_threads()
returns table (user_id uuid, unread int)
language plpgsql
security definer
set search_path = public
as $$
begin
    if not public.is_admin() then
        raise exception 'only the founder can read this';
    end if;
    return query
        select m.user_id, count(*)::int
          from public.chat_messages m
          left join public.chat_founder_reads r on r.user_id = m.user_id
         where m.direction = 'out'
           and m.user_id is not null
           and m.created_at > coalesce(r.last_read_at, 'epoch'::timestamptz)
         group by m.user_id;
end $$;

create or replace function public.admin_mark_thread_read(p_uid uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
    if not public.is_admin() then
        raise exception 'only the founder can mark a thread read';
    end if;
    insert into public.chat_founder_reads (user_id, last_read_at) values (p_uid, now())
    on conflict (user_id) do update set last_read_at = now();
    return true;
end $$;

grant execute on function public.admin_unread_threads() to authenticated;
grant execute on function public.admin_mark_thread_read(uuid) to authenticated;
