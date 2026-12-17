-- A temporary password is a way in, not a password to keep.
--
-- When the founder sets one from the control room the account is marked, and the site asks
-- the student for a password of their own the next time they sign in. The mark is cleared by
-- the student's own call once they have set it, and by nothing else.

alter table public.profiles add column if not exists must_change_pw boolean not null default false;

create or replace function public.admin_set_password(p_uid uuid, p_password text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
    if not public.is_admin() then
        raise exception 'only the founder can set a password';
    end if;
    if p_password is null or length(btrim(p_password)) < 8 then
        raise exception 'a password needs 8 characters or more';
    end if;
    update auth.users
       set encrypted_password = crypt(btrim(p_password), gen_salt('bf')),
           updated_at = now()
     where id = p_uid;
    if not found then
        raise exception 'no such account';
    end if;
    update public.profiles set must_change_pw = true where id = p_uid;
    return 'ok';
end $$;

/* The student has just chosen their own password, so the mark comes off. Their own row only. */
create or replace function public.password_changed()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.uid() is null then
        raise exception 'not signed in';
    end if;
    update public.profiles set must_change_pw = false where id = auth.uid();
    return true;
end $$;

grant execute on function public.password_changed() to authenticated;
