-- Future Nurse: database for the real (online) version.
-- Nothing here has been run anywhere. It is the plan for a Supabase project.
-- Order: run the whole file once in the Supabase SQL editor.

-- ── students ──────────────────────────────────────────────
-- Supabase keeps the email and password itself (auth.users). This table adds
-- the rest: name, plan, and the invitation code printed on the admin page.
create table public.profiles (
    id uuid primary key references auth.users on delete cascade,
    first_name text not null default '',
    family_name text not null default '',
    role text not null default 'student' check (role in ('student', 'admin')),
    premium boolean not null default false,
    premium_at timestamptz,
    invite_code text not null unique default 'FN-' || upper(substr(md5(random()::text), 1, 4)) || '-' || upper(substr(md5(random()::text), 5, 4)),
    created_at timestamptz not null default now()
);

-- an admin is only ever made by another admin (or by hand in the SQL editor once)
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
    select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
    insert into public.profiles (id, first_name, family_name)
    values (new.id, coalesce(new.raw_user_meta_data->>'first_name', ''), coalesce(new.raw_user_meta_data->>'family_name', ''));
    return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ── premium: granted, never self-assigned ─────────────────
create table public.premium_codes (
    code text primary key,
    created_at timestamptz not null default now(),
    created_by uuid references public.profiles (id),
    used_by uuid references public.profiles (id),
    used_at timestamptz
);

create or replace function public.redeem_premium(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare c public.premium_codes;
begin
    if auth.uid() is null then return 'invalid'; end if;
    select * into c from public.premium_codes where code = upper(trim(p_code)) for update;
    if not found then return 'invalid'; end if;
    if c.used_by is not null then return 'used'; end if;
    update public.premium_codes set used_by = auth.uid(), used_at = now() where code = c.code;
    update public.profiles set premium = true, premium_at = now() where id = auth.uid();
    return 'ok';
end;
$$;
revoke all on function public.redeem_premium(text) from public;
grant execute on function public.redeem_premium(text) to authenticated;

-- ── visits (who came, when, which page) ───────────────────
create table public.visits (
    id bigserial primary key,
    at timestamptz not null default now(),
    visitor uuid not null,
    user_id uuid references public.profiles (id) on delete set null,
    path text not null
);
create index visits_at_idx on public.visits (at desc);

-- ── progress ──────────────────────────────────────────────
create table public.answers (
    user_id uuid not null references public.profiles (id) on delete cascade,
    question_id text not null,
    correct boolean not null,
    answered_at timestamptz not null default now(),
    primary key (user_id, question_id)
);

create table public.exams (
    id bigserial primary key,
    user_id uuid not null references public.profiles (id) on delete cascade,
    taken_at timestamptz not null default now(),
    mode text not null,
    questions int not null,
    correct int not null,
    seconds int not null default 0
);

create table public.certificates (
    id text primary key,
    user_id uuid not null references public.profiles (id) on delete cascade,
    name text not null,
    mode text not null,
    questions int not null,
    correct int not null,
    issued_at timestamptz not null default now()
);

-- ── the question bank ─────────────────────────────────────
create table public.subjects (
    name text primary key,
    name_ar text not null default '',
    created_at timestamptz not null default now()
);

create table public.questions (
    id text primary key,
    subject text not null references public.subjects (name) on update cascade,
    level text not null default 'medium' check (level in ('easy', 'medium', 'hard')),
    stem text not null,
    options jsonb not null,          -- ["option A", "option B", "option C", "option D"]
    answer int not null check (answer between 0 and 3),
    reason text not null,
    notes jsonb not null,            -- why each option is right or wrong, four strings
    stem_ar text not null default '',
    options_ar jsonb not null default '[]',
    reason_ar text not null default '',
    status text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
    batch text,                      -- which reviewed batch it came in with
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index questions_status_idx on public.questions (status, subject);

create table public.specialties (
    id text primary key,
    name text not null,
    name_ar text not null default '',
    description text not null default '',
    subjects text[] not null default '{}',
    created_at timestamptz not null default now()
);

create table public.announcements (
    id text primary key,
    title text not null,
    body text not null,
    premium_only boolean not null default false,
    created_at timestamptz not null default now()
);

create table public.videos (
    id text primary key,
    title text not null,
    description text not null default '',
    kind text not null check (kind in ('link', 'file')),
    url text,
    storage_path text,               -- for uploaded files, in the private "videos" bucket
    premium_only boolean not null default false,
    created_at timestamptz not null default now()
);

-- ── row level security: the rules live in the database, not the page ──
alter table public.profiles enable row level security;
alter table public.premium_codes enable row level security;
alter table public.visits enable row level security;
alter table public.answers enable row level security;
alter table public.exams enable row level security;
alter table public.certificates enable row level security;
alter table public.subjects enable row level security;
alter table public.questions enable row level security;
alter table public.specialties enable row level security;
alter table public.announcements enable row level security;
alter table public.videos enable row level security;

-- a student sees and edits only their own row, and cannot touch role or premium
create policy "own profile read" on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "own profile update" on public.profiles for update using (id = auth.uid() or public.is_admin())
    with check (
        public.is_admin()
        or (id = auth.uid() and role = 'student' and premium = (select p.premium from public.profiles p where p.id = auth.uid()))
    );
create policy "admin profile write" on public.profiles for insert with check (public.is_admin());

create policy "admin codes" on public.premium_codes for all using (public.is_admin()) with check (public.is_admin());
create policy "student sees a code they used" on public.premium_codes for select using (used_by = auth.uid());

create policy "visit insert" on public.visits for insert with check (auth.uid() is null or user_id is null or user_id = auth.uid());
create policy "visits admin read" on public.visits for select using (public.is_admin());

create policy "own answers" on public.answers for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "answers admin read" on public.answers for select using (public.is_admin());
create policy "own exams" on public.exams for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "exams admin read" on public.exams for select using (public.is_admin());
create policy "own certificates" on public.certificates for select using (user_id = auth.uid() or public.is_admin());
create policy "certificate insert" on public.certificates for insert with check (user_id = auth.uid());

-- questions: everyone reads published ones, only the admin writes
create policy "published questions" on public.questions for select using (status = 'published' or public.is_admin());
create policy "admin questions" on public.questions for all using (public.is_admin()) with check (public.is_admin());
create policy "subjects read" on public.subjects for select using (true);
create policy "admin subjects" on public.subjects for all using (public.is_admin()) with check (public.is_admin());
create policy "specialties read" on public.specialties for select using (true);
create policy "admin specialties" on public.specialties for all using (public.is_admin()) with check (public.is_admin());
create policy "announcements read" on public.announcements for select using (not premium_only or public.is_admin() or exists (select 1 from public.profiles p where p.id = auth.uid() and p.premium));
create policy "admin announcements" on public.announcements for all using (public.is_admin()) with check (public.is_admin());
create policy "videos read" on public.videos for select using (not premium_only or public.is_admin() or exists (select 1 from public.profiles p where p.id = auth.uid() and p.premium));
create policy "admin videos" on public.videos for all using (public.is_admin()) with check (public.is_admin());

-- ── video files: private bucket, admin writes, premium reads ──
insert into storage.buckets (id, name, public) values ('videos', 'videos', false) on conflict do nothing;
create policy "admin uploads videos" on storage.objects for insert with check (bucket_id = 'videos' and public.is_admin());
create policy "admin deletes videos" on storage.objects for delete using (bucket_id = 'videos' and public.is_admin());
create policy "premium watches videos" on storage.objects for select using (
    bucket_id = 'videos' and exists (select 1 from public.profiles p where p.id = auth.uid() and (p.premium or p.role = 'admin'))
);

-- ── make yourself the admin, once, after you sign up normally ──
-- update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'YOUR-EMAIL');
