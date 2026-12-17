-- A one-time set-password link, for when mail cannot be sent.
--
-- The founder makes a link for one account, sends it himself, and the student opens it and
-- types a password of their own. The token is random, tied to one account, expires, and
-- works once. The password never passes through the founder, through an email, or through a
-- log line: only the hash is written, by a function that runs as the table's owner.

create table if not exists public.password_links (
    token text primary key,
    user_id uuid not null references public.profiles (id) on delete cascade,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    used_at timestamptz
);
alter table public.password_links enable row level security;
revoke all on public.password_links from anon, authenticated;

/* The founder's side: a fresh token for one account. Admin only, checked in the database. */
create or replace function public.admin_password_link(p_uid uuid, p_hours int default 24)
returns text
language plpgsql
security definer
set search_path = public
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
    /* old unused links for this account die when a new one is made, so only one is ever live */
    update public.password_links set used_at = now() where user_id = p_uid and used_at is null;
    v_token := replace(replace(replace(encode(gen_random_bytes(24), 'base64'), '/', '_'), '+', '-'), '=', '');
    insert into public.password_links (token, user_id, expires_at) values (v_token, p_uid, now() + make_interval(hours => p_hours));
    return v_token;
end $$;

/* The visitor's side: open the link, choose a password, the link burns. No session needed. */
create or replace function public.redeem_password_link(p_token text, p_password text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    v_uid uuid;
begin
    if p_password is null or length(btrim(p_password)) < 8 then
        return 'short';
    end if;
    select user_id into v_uid
      from public.password_links
     where token = btrim(p_token) and used_at is null and expires_at > now()
     for update;
    if v_uid is null then
        return 'bad';
    end if;
    update auth.users
       set encrypted_password = crypt(btrim(p_password), gen_salt('bf')),
           updated_at = now()
     where id = v_uid;
    update public.password_links set used_at = now() where token = btrim(p_token);
    /* they chose this password themselves, so no "change it on the way in" mark */
    update public.profiles set must_change_pw = false where id = v_uid;
    return 'ok';
end $$;

grant execute on function public.redeem_password_link(text, text) to anon, authenticated;
grant execute on function public.admin_password_link(uuid, int) to authenticated;
