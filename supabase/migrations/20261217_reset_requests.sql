-- "Forgotten your password?" files a request instead of sending mail.
--
-- The person types the email they registered with. The answer is always the same sentence,
-- whether or not that address has an account, so the screen cannot be used to find out who
-- is registered. The founder sees the request in the control room and sends a one-time link
-- himself, then marks it handled.

create table if not exists public.password_requests (
    id bigserial primary key,
    email text not null,
    user_id uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    handled_at timestamptz,
    dismissed_at timestamptz
);
create index if not exists password_requests_recent_idx on public.password_requests (created_at desc);
alter table public.password_requests enable row level security;
revoke all on public.password_requests from anon, authenticated;

/* Anyone, signed in or not. Always the same answer. */
create or replace function public.request_password_reset(p_email text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
    v_email text := lower(btrim(coalesce(p_email, '')));
    v_uid uuid;
begin
    if v_email = '' or length(v_email) > 200 then
        return 'ok';
    end if;
    select p.id into v_uid from public.profiles p join auth.users u on u.id = p.id where lower(u.email) = v_email limit 1;
    /* the same row is filed either way; only the founder can tell them apart */
    insert into public.password_requests (email, user_id) values (v_email, v_uid);
    /* and it shows up in the conversation with that student, so the founder answers it there */
    if v_uid is not null then
        insert into public.chat_messages (user_id, direction, kind, body)
        values (v_uid, 'out', 'help', 'Forgotten password request');
    end if;
    return 'ok';
end $$;

/* The founder's list: newest first, the ones still open. */
create or replace function public.admin_password_requests()
returns table (id bigint, email text, name text, user_id uuid, created_at timestamptz, handled_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
    if not public.is_admin() then
        raise exception 'only the founder can read the requests';
    end if;
    return query
        select r.id, r.email::text,
               coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.family_name, '')), ''), '')::text,
               r.user_id, r.created_at, r.handled_at
          from public.password_requests r
          left join public.profiles p on p.id = r.user_id
         where r.dismissed_at is null
         order by r.created_at desc
         limit 30;
end $$;

/* Handled once he has copied a link; dismissed when it is not wanted. */
create or replace function public.admin_request_done(p_id bigint, p_dismiss boolean default false)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
    if not public.is_admin() then
        raise exception 'only the founder can close a request';
    end if;
    if p_dismiss then
        update public.password_requests set dismissed_at = now() where id = p_id;
    else
        update public.password_requests set handled_at = now() where id = p_id;
    end if;
    return true;
end $$;

grant execute on function public.request_password_reset(text) to anon, authenticated;
grant execute on function public.admin_password_requests() to authenticated;
grant execute on function public.admin_request_done(bigint, boolean) to authenticated;
