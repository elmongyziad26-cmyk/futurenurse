-- Read receipts, for the founder's side of a conversation only.
--
-- One tick: the message is written. Two ticks: the student's chat has loaded it. Blue ticks:
-- the student had that conversation open with the message on screen. The student's own chat
-- shows nothing extra - the ticks are the founder's view.

alter table public.chat_messages add column if not exists delivered_at timestamptz;
alter table public.chat_messages add column if not exists seen_at timestamptz;

create or replace function public.chat_mark_delivered()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
    if auth.uid() is null then return 0; end if;
    update public.chat_messages
       set delivered_at = now()
     where user_id = auth.uid() and direction = 'in' and delivered_at is null;
    get diagnostics n = row_count;
    return n;
end $$;

create or replace function public.chat_mark_seen()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
    if auth.uid() is null then return 0; end if;
    update public.chat_messages
       set seen_at = now(), delivered_at = coalesce(delivered_at, now())
     where user_id = auth.uid() and direction = 'in' and seen_at is null;
    get diagnostics n = row_count;
    return n;
end $$;

grant execute on function public.chat_mark_delivered() to authenticated;
grant execute on function public.chat_mark_seen() to authenticated;
