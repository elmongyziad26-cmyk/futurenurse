-- The founder's desk on the Students tab: a message to one student, and a prize.
--
-- Both end up in that student's chat:
--   * a message the founder writes (kind 'founder')
--   * a prize: days of premium with the end date, announced in the chat as a badge
--     (kind 'prize'). One call does both, so a prize message never arrives without the
--     days behind it, and days are never added without the student being told.

alter table public.chat_messages drop constraint if exists chat_messages_kind_check;
alter table public.chat_messages add constraint chat_messages_kind_check
    check (kind in ('help', 'broadcast', 'quiz', 'founder', 'prize'));

create or replace function public.admin_give_prize(p_uid uuid, p_days int, p_note text default '')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
    v_end timestamptz;
    v_note text := btrim(coalesce(p_note, ''));
    v_body text;
begin
    if not public.is_admin() then
        raise exception 'only the founder can give a prize';
    end if;
    if p_days is null or p_days < 1 or p_days > 365 then
        raise exception 'a prize is between 1 and 365 days';
    end if;
    update public.profiles
       set premium = true,
           premium_until = greatest(coalesce(premium_until, now()), now()) + make_interval(days => p_days)
     where id = p_uid
     returning premium_until into v_end;
    if v_end is null then
        raise exception 'no such student';
    end if;
    v_body := 'Prize from your teacher: ' || p_days || ' days of premium, until ' || to_char(v_end, 'DD Mon YYYY') || '.';
    if v_note <> '' then
        v_body := v_body || E'\n' || v_note;
    end if;
    insert into public.chat_messages (user_id, direction, kind, body, meta)
    values (p_uid, 'in', 'prize', v_body, jsonb_build_object('days', p_days, 'until', v_end));
    return to_char(v_end, 'YYYY-MM-DD');
end $$;

-- The founder writes a row for someone else, so the insert needs the sequence behind the
-- table's id column too. Without this the message fails with "permission denied for
-- sequence chat_messages_id_seq" even though the row policy allows it.
grant usage, select on sequence public.chat_messages_id_seq to authenticated;

grant execute on function public.admin_give_prize(uuid, int, text) to authenticated;
