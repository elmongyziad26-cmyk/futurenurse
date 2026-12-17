-- The founder's messenger: one row per registered student, newest message first, with the
-- last message, when it was, and how many of their messages he has not opened.

create or replace function public.admin_threads()
returns table (user_id uuid, name text, email text, last_body text, last_at timestamptz, last_dir text, unread int)
language plpgsql
security definer
set search_path = public
as $$
begin
    if not public.is_admin() then
        raise exception 'only the founder can read this';
    end if;
    return query
        select p.id,
               coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.family_name, '')), ''), u.email, 'Student')::text,
               coalesce(u.email, '')::text,
               coalesce(m.body, '')::text,
               m.created_at,
               coalesce(m.direction, '')::text,
               coalesce((
                   select count(*)::int from public.chat_messages c
                    where c.user_id = p.id and c.direction = 'out'
                      and c.created_at > coalesce(r.last_read_at, 'epoch'::timestamptz)
               ), 0)
          from public.profiles p
          join auth.users u on u.id = p.id
          left join public.chat_founder_reads r on r.user_id = p.id
          left join lateral (
              select c.body, c.created_at, c.direction
                from public.chat_messages c
               where c.user_id = p.id
               order by c.created_at desc
               limit 1
          ) m on true
         order by coalesce(m.created_at, p.created_at) desc
         limit 200;
end $$;

grant execute on function public.admin_threads() to authenticated;
