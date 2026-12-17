-- Reset password, from the control room, two ways.
--
--  1. A reset link by email: the student sets their own password. Nothing secret passes
--     through the founder.
--  2. A temporary password the founder types himself and reads back to the student, for
--     when the email does not arrive.
--
-- Nothing here can read an existing password: only a hash is stored, and this function
-- writes a new one. The account is updated through the auth table, so the hash is made the
-- same way the sign-in path expects it.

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
    return 'ok';
end $$;

grant execute on function public.admin_set_password(uuid, text) to authenticated;
