-- The waiting page: the student submits their email, the page waits, and the moment the
-- founder sends a link the page picks it up by itself.
--
-- The page makes a random waiter id and files it with the request. The founder's link is
-- minted against that waiter, and only that waiter can claim it, once.

alter table public.password_requests add column if not exists waiter text;
alter table public.password_links add column if not exists waiter text;

create or replace function public.request_password_reset(p_email text, p_waiter text default null)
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
    insert into public.password_requests (email, user_id, waiter) values (v_email, v_uid, nullif(btrim(coalesce(p_waiter, '')), ''));
    if v_uid is not null then
        insert into public.chat_messages (user_id, direction, kind, body)
        values (v_uid, 'out', 'help', 'Forgotten password request');
    end if;
    return 'ok';
end $$;

create or replace function public.admin_password_link(p_uid uuid, p_hours int default 24, p_waiter text default null)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    v_token text;
begin
    if not public.is_admin() then
        raise exception 'only the founder can make a link';
    end if;
    if p_hours is null or p_hours < 1 or p_hours > 168 then
        raise exception 'a link lasts between 1 and 168 hours';
    end if;
    if not exists (select 1 from public.profiles where id = p_uid) then
        raise exception 'no such account';
    end if;
    update public.password_links set used_at = now() where user_id = p_uid and used_at is null;
    v_token := replace(replace(replace(encode(gen_random_bytes(24), 'base64'), '/', '_'), '+', '-'), '=', '');
    insert into public.password_links (token, user_id, expires_at, waiter)
    values (v_token, p_uid, now() + make_interval(hours => p_hours), nullif(btrim(coalesce(p_waiter, '')), ''));
    return v_token;
end $$;

create or replace function public.claim_password_link(p_waiter text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
    v_token text;
begin
    if coalesce(btrim(p_waiter), '') = '' then return null; end if;
    select token into v_token
      from public.password_links
     where waiter = btrim(p_waiter) and used_at is null and expires_at > now()
     order by created_at desc
     limit 1;
    if v_token is null then return null; end if;
    update public.password_links set waiter = null where token = v_token;
    return v_token;
end $$;

grant execute on function public.request_password_reset(text, text) to anon, authenticated;
grant execute on function public.claim_password_link(text) to anon, authenticated;
grant execute on function public.admin_password_link(uuid, int, text) to authenticated;

-- the returned columns gain the waiter, so the old signature has to go first
drop function if exists public.admin_password_requests();

create or replace function public.admin_password_requests()
returns table (id bigint, email text, name text, user_id uuid, waiter text, created_at timestamptz, handled_at timestamptz)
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
               r.user_id, r.waiter::text, r.created_at, r.handled_at
          from public.password_requests r
          left join public.profiles p on p.id = r.user_id
         where r.dismissed_at is null
         order by r.created_at desc
         limit 30;
end $$;
