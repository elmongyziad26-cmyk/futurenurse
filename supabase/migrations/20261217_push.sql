-- Web push: the browser subscription each student created, and the key pair the sender
-- signs with. The public half is readable by the site (the browser needs it to subscribe);
-- the private half is readable only by the service role, so it never reaches a bundle.

create table if not exists public.push_subscriptions (
    id bigserial primary key,
    user_id uuid not null references public.profiles (id) on delete cascade,
    endpoint text not null unique,
    p256dh text not null,
    auth text not null,
    created_at timestamptz not null default now(),
    last_ok_at timestamptz
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "own push subscription" on public.push_subscriptions;
create policy "own push subscription" on public.push_subscriptions
    for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.push_keys (
    id int primary key,
    public_key text not null,
    private_key text not null,
    created_at timestamptz not null default now()
);
alter table public.push_keys enable row level security;
-- no policy at all: only the service role (the sender) can read this table

-- the browser needs the public half to subscribe
create or replace view public.push_public_key
with (security_invoker = off) as
    select public_key from public.push_keys where id = 1;
grant select on public.push_public_key to anon, authenticated;

create table if not exists public.push_log (
    id bigserial primary key,
    kind text not null,
    title text not null,
    body text not null,
    sent int not null default 0,
    failed int not null default 0,
    created_at timestamptz not null default now()
);
alter table public.push_log enable row level security;
drop policy if exists "admin push log" on public.push_log;
create policy "admin push log" on public.push_log for select using (public.is_admin());
