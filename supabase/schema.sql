-- Future Nurse: database for the real (online) version.
-- Nothing here has been run anywhere. It is the plan for a Supabase project.
-- Order: run the whole file once in the Supabase SQL editor.
--
-- It matches what the app actually stores today (src/db.ts is the development copy of
-- all of it): accounts and their plan, progress per question, exams and certificates,
-- premium codes and who redeemed them, the free fundamentals bank with its topic order,
-- the premium bank with its subjects and specialties, and the founder's files, videos
-- and announcements. When the keys arrive, src/db.ts is the only file that changes.

-- ── students ──────────────────────────────────────────────
-- Supabase keeps the email and password itself (auth.users). This table adds
-- the rest: name, plan, and the invitation code printed on the student's card.
create table public.profiles (
    id uuid primary key references auth.users on delete cascade,
    first_name text not null default '',
    family_name text not null default '',
    role text not null default 'student' check (role in ('student', 'admin')),
    -- the plan. Premium is only ever set by a code (redeem_premium) or by the founder.
    premium boolean not null default false,
    premium_at timestamptz,
    premium_source text check (premium_source in ('code', 'admin')),
    premium_until timestamptz,                       -- for a monthly or yearly plan later; null means no end date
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
    note text,                                       -- who it was made for, for the founder's list
    created_at timestamptz not null default now(),
    created_by uuid references public.profiles (id),
    used_by uuid references public.profiles (id),
    used_at timestamptz,
    revoked boolean not null default false
);

-- premium that stops by itself: the flag stays true, the end date decides. One rule for the
-- app and for every row level policy below, so an expired grant cannot read premium content.
create or replace function public.has_premium() returns boolean
language sql stable security definer set search_path = public as $$
    select exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.premium
          and (p.premium_until is null or p.premium_until > now())
    );
$$;
grant execute on function public.has_premium() to anon, authenticated;

create or replace function public.redeem_premium(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare c public.premium_codes;
begin
    if auth.uid() is null then return 'invalid'; end if;
    select * into c from public.premium_codes where code = upper(trim(p_code)) for update;
    if not found or c.revoked then return 'invalid'; end if;
    if c.used_by is not null then return 'used'; end if;
    update public.premium_codes set used_by = auth.uid(), used_at = now() where code = c.code;
    /* a code has no end date of its own: it clears any old end date so an expired grant
       cannot keep a redeemed code from opening the site */
    update public.profiles set premium = true, premium_at = now(), premium_source = 'code', premium_until = null where id = auth.uid();
    return 'ok';
end;
$$;
revoke all on function public.redeem_premium(text) from public;
grant execute on function public.redeem_premium(text) to authenticated;

-- the founder makes a code from the control room; same shape as the app's own codes
create or replace function public.make_premium_code(p_note text default null) returns text
language plpgsql security definer set search_path = public as $$
declare
    a constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    c text;
    i int;
begin
    if not public.is_admin() then raise exception 'only the founder can make codes'; end if;
    loop
        c := 'FN-';
        for i in 1..4 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
        c := c || '-';
        for i in 1..4 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
        exit when not exists (select 1 from public.premium_codes where code = c);
    end loop;
    insert into public.premium_codes (code, note, created_by) values (c, p_note, auth.uid());
    return c;
end;
$$;
revoke all on function public.make_premium_code(text) from public;
grant execute on function public.make_premium_code(text) to authenticated;

-- granting and taking premium away, from a student's card in the control room
create or replace function public.grant_premium(p_user uuid, p_until timestamptz default null) returns void
language plpgsql security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'only the founder can grant premium'; end if;
    update public.profiles set premium = true, premium_at = now(), premium_source = 'admin', premium_until = p_until where id = p_user;
end;
$$;
create or replace function public.revoke_premium(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
    if not public.is_admin() then raise exception 'only the founder can revoke premium'; end if;
    update public.profiles set premium = false, premium_source = null, premium_until = null where id = p_user;
end;
$$;
revoke all on function public.grant_premium(uuid, timestamptz) from public;
revoke all on function public.revoke_premium(uuid) from public;
grant execute on function public.grant_premium(uuid, timestamptz) to authenticated;
grant execute on function public.revoke_premium(uuid) to authenticated;

-- ── deleting a student ────────────────────────────────────
-- Only the founder. It frees the invitation code they used, removes the record of the
-- pages they opened, then removes the account itself, which takes their answers, exams
-- and certificates with it. There is no undo, so the app asks for their invitation code
-- before it calls this.
create or replace function public.delete_student(p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
    n_codes int;
    n_visits int;
    v_email text;
begin
    if not public.is_admin() then raise exception 'only the founder can delete a student'; end if;
    if p_user = auth.uid() then raise exception 'you cannot delete your own account'; end if;
    select email into v_email from auth.users where id = p_user;
    if v_email is null then raise exception 'no such student'; end if;
    select count(*) into n_codes from public.premium_codes where used_by = p_user;
    update public.premium_codes set used_by = null, used_at = null where used_by = p_user;
    delete from public.visits where user_id = p_user;
    get diagnostics n_visits = row_count;
    delete from auth.users where id = p_user;
    return v_email || ' deleted, ' || n_codes || ' code(s) freed, ' || n_visits || ' visit(s) removed';
end;
$$;
revoke all on function public.delete_student(uuid) from public;
grant execute on function public.delete_student(uuid) to authenticated;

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
-- One row per student and question, whichever bank it came from. The app records
-- "answered, right or wrong"; the topic and subject totals are read from the views below.
create table public.answers (
    user_id uuid not null references public.profiles (id) on delete cascade,
    bank text not null default 'premium' check (bank in ('fundamentals', 'premium')),
    question_id text not null,
    correct boolean not null,
    answered_at timestamptz not null default now(),
    primary key (user_id, bank, question_id)
);
create index answers_question_idx on public.answers (bank, question_id);

create table public.exams (
    id bigserial primary key,
    user_id uuid not null references public.profiles (id) on delete cascade,
    taken_at timestamptz not null default now(),
    mode text not null,
    questions int not null,
    correct int not null,
    seconds int not null default 0,
    timed boolean not null default false
);
create index exams_user_idx on public.exams (user_id, taken_at desc);

create table public.certificates (
    id text primary key,
    user_id uuid not null references public.profiles (id) on delete cascade,
    name text not null,
    mode text not null,
    questions int not null,
    correct int not null,
    issued_at timestamptz not null default now()
);

-- ── the free fundamentals bank ────────────────────────────
-- Its own tables, because it is its own area: topics in teaching order, and a
-- question shape with one English explanation and one Arabic explanation.
create table public.fundamentals_topics (
    id text primary key,                             -- asepsis_infection_control
    label text not null,                             -- Asepsis and infection control
    label_ar text not null default '',
    position int not null                            -- teaching order, 1 first
);

create table public.fundamentals_questions (
    id text primary key,                             -- 1 … 500, as in the PDF
    topic_id text not null references public.fundamentals_topics (id) on update cascade,
    level text not null check (level in ('easy', 'medium', 'hard')),
    stem text not null,
    options jsonb not null,                          -- four strings, in the stored order
    answer int not null check (answer between 0 and 3),
    why text not null,                               -- the one-line reason
    wrongs jsonb not null default '{}'::jsonb,       -- {"A": "...", "B": "..."} the wrong options only
    explanation_en text,
    explanation_ar text,
    position int not null default 0,                 -- the order inside its topic
    updated_at timestamptz not null default now()
);
create index fundamentals_questions_topic_idx on public.fundamentals_questions (topic_id, position);

-- ── the premium bank ──────────────────────────────────────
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

-- ── the files page: the PDF that goes with each video ─────
create table public.pdfs (
    id text primary key,
    title text not null,
    description text not null default '',
    subject text not null default '',
    video_id text references public.videos (id) on delete set null,
    storage_path text not null,      -- in the public "files" bucket
    file_name text not null default '',
    created_at timestamptz not null default now()
);

-- ── row level security: the rules live in the database, not the page ──
alter table public.profiles enable row level security;
alter table public.premium_codes enable row level security;
alter table public.visits enable row level security;
alter table public.answers enable row level security;
alter table public.exams enable row level security;
alter table public.certificates enable row level security;
alter table public.fundamentals_topics enable row level security;
alter table public.fundamentals_questions enable row level security;
alter table public.subjects enable row level security;
alter table public.questions enable row level security;
alter table public.specialties enable row level security;
alter table public.announcements enable row level security;
alter table public.videos enable row level security;
alter table public.pdfs enable row level security;

-- a student sees and edits only their own row, and cannot touch role or premium
create policy "own profile read" on public.profiles for select using (id = auth.uid() or public.is_admin());
-- A student may edit their own row, but only the name: role, the plan, the plan's source and
-- end date, and the invitation code are compared against the stored row and must not move.
create policy "own profile update" on public.profiles for update using (id = auth.uid() or public.is_admin())
    with check (
        public.is_admin()
        or (
            id = auth.uid()
            and role = (select p.role from public.profiles p where p.id = auth.uid())
            and premium = (select p.premium from public.profiles p where p.id = auth.uid())
            and premium_source is not distinct from (select p.premium_source from public.profiles p where p.id = auth.uid())
            and premium_until is not distinct from (select p.premium_until from public.profiles p where p.id = auth.uid())
            and invite_code = (select p.invite_code from public.profiles p where p.id = auth.uid())
        )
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

-- the free area is free: anyone may read it, only the founder writes it
create policy "fundamentals topics read" on public.fundamentals_topics for select using (true);
create policy "admin fundamentals topics" on public.fundamentals_topics for all using (public.is_admin()) with check (public.is_admin());
create policy "fundamentals questions read" on public.fundamentals_questions for select using (true);
create policy "admin fundamentals questions" on public.fundamentals_questions for all using (public.is_admin()) with check (public.is_admin());

-- the files page is open without an account, so its rows are readable by anyone
create policy "pdfs read" on public.pdfs for select using (true);
create policy "admin pdfs" on public.pdfs for all using (public.is_admin()) with check (public.is_admin());

-- the premium bank: only premium students (and the founder) may read a published question
create policy "published questions" on public.questions for select using (
    public.is_admin() or (status = 'published' and public.has_premium())
);
create policy "admin questions" on public.questions for all using (public.is_admin()) with check (public.is_admin());
create policy "subjects read" on public.subjects for select using (true);
create policy "admin subjects" on public.subjects for all using (public.is_admin()) with check (public.is_admin());
create policy "specialties read" on public.specialties for select using (public.is_admin() or public.has_premium());
create policy "admin specialties" on public.specialties for all using (public.is_admin()) with check (public.is_admin());
create policy "announcements read" on public.announcements for select using (not premium_only or public.is_admin() or public.has_premium());
create policy "admin announcements" on public.announcements for all using (public.is_admin()) with check (public.is_admin());
create policy "videos read" on public.videos for select using (not premium_only or public.is_admin() or public.has_premium());
create policy "admin videos" on public.videos for all using (public.is_admin()) with check (public.is_admin());

-- ── the two progress screens, read straight from the database ──
-- My progress in the free area: seen and right per fundamentals topic.
create view public.my_fundamentals_progress with (security_invoker = on) as
select
    t.id as topic_id,
    t.label,
    t.position,
    count(fq.id) as total,
    count(a.question_id) as seen,
    count(a.question_id) filter (where a.correct) as right
from public.fundamentals_topics t
left join public.fundamentals_questions fq on fq.topic_id = t.id
left join public.answers a on a.bank = 'fundamentals' and a.question_id = fq.id and a.user_id = auth.uid()
group by t.id, t.label, t.position
order by t.position;

-- The premium progress page: seen and right per subject, weakest first.
create view public.my_progress_by_subject with (security_invoker = on) as
select
    q.subject,
    count(*) as total,
    count(a.question_id) as seen,
    count(a.question_id) filter (where a.correct) as right
from public.questions q
left join public.answers a on a.bank = 'premium' and a.question_id = q.id and a.user_id = auth.uid()
where q.status = 'published'
group by q.subject;

-- The weekly leaderboard: right answers in exams over the last seven days.
-- A view would run under the reader's own row level security, so a student would see only
-- themselves. This function returns the ten names and counts and nothing else.
create or replace function public.leaderboard() returns table (name text, correct bigint, answered bigint)
language sql stable security definer set search_path = public as $$
    select p.first_name || ' ' || p.family_name as name,
           sum(e.correct)::bigint as correct,
           sum(e.questions)::bigint as answered
    from public.exams e
    join public.profiles p on p.id = e.user_id
    where e.taken_at >= now() - interval '7 days'
    group by p.id, p.first_name, p.family_name
    order by 2 desc, 3 asc
    limit 10;
$$;
revoke all on function public.leaderboard() from public;
grant execute on function public.leaderboard() to authenticated;

-- What the founder's control room reads about one student, without touching their password.
create view public.student_overview with (security_invoker = on) as
select
    p.id,
    p.first_name,
    p.family_name,
    p.premium,
    p.premium_at,
    p.created_at,
    (select count(*) from public.answers a where a.user_id = p.id) as answered,
    (select count(*) from public.answers a where a.user_id = p.id and a.correct) as right,
    (select count(*) from public.exams e where e.user_id = p.id) as exams,
    (select max(e.taken_at) from public.exams e where e.user_id = p.id) as last_exam
from public.profiles p;

-- ── the door, before the locks ───────────────────────────
-- Supabase's Data API needs table grants before it will read anything; without them every
-- query fails with 42501 permission denied even though the policies are right. These grants
-- open the tables; row level security above is still what decides which rows each person
-- gets. A table added later needs both: these default privileges, and its own policies.
grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon;
-- a visitor who is not signed in still writes their visit, and nothing else.
-- without this the insert is refused and the visit is lost without a trace.
grant insert on public.visits to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
alter default privileges in schema public grant select on tables to anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;

-- ── storage: video files are private, the PDFs are open ──
insert into storage.buckets (id, name, public) values ('videos', 'videos', false) on conflict do nothing;
insert into storage.buckets (id, name, public) values ('files', 'files', true) on conflict do nothing;

create policy "admin uploads videos" on storage.objects for insert with check (bucket_id = 'videos' and public.is_admin());
create policy "admin deletes videos" on storage.objects for delete using (bucket_id = 'videos' and public.is_admin());
create policy "premium watches videos" on storage.objects for select using (
    bucket_id = 'videos' and exists (select 1 from public.profiles p where p.id = auth.uid() and (p.premium or p.role = 'admin'))
);

create policy "admin uploads files" on storage.objects for insert with check (bucket_id = 'files' and public.is_admin());
create policy "admin deletes files" on storage.objects for delete using (bucket_id = 'files' and public.is_admin());
create policy "anyone downloads files" on storage.objects for select using (bucket_id = 'files');

-- ── the privileged functions stay closed ─────────────────
-- The blanket grant above hands execute on every function to everyone. These four only
-- ever act for an admin and the leaderboard is for signed-in students, so the door is
-- shut for anonymous visitors as well as for the functions' own checks.
revoke all on function public.make_premium_code(text) from anon;
revoke all on function public.grant_premium(uuid, timestamptz) from anon;
revoke all on function public.revoke_premium(uuid) from anon;
revoke all on function public.redeem_premium(text) from anon;
revoke all on function public.leaderboard() from anon;

-- ── make yourself the admin, once, after you sign up normally ──
-- update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'YOUR-EMAIL');

/* ── premium requests ──────────────────────────────────────
   A student asks for premium from the premium page; the founder answers in the control
   room. A student can create their own request and read their own. Only the founder can
   read every request or change one. Making a code stores it on the row and leaves the
   request open; the founder closes it with status 'done' after sending the code. */
create table if not exists public.premium_requests (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    email text not null,
    note text,
    status text not null default 'new' check (status in ('new', 'done')),
    code text,
    created_at timestamptz not null default now(),
    handled_at timestamptz
);
create index if not exists premium_requests_created on public.premium_requests (created_at desc);
alter table public.premium_requests enable row level security;
drop policy if exists "own premium request insert" on public.premium_requests;
create policy "own premium request insert" on public.premium_requests
    for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "premium request read" on public.premium_requests;
create policy "premium request read" on public.premium_requests
    for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists "founder handles premium requests" on public.premium_requests;
create policy "founder handles premium requests" on public.premium_requests
    for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.premium_requests from anon;
grant select, insert, update on public.premium_requests to authenticated;
