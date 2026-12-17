-- Which option the student picked, so an answered question shows their own answer again
-- after a reload, a sign-out, or on another device. The right/wrong flag already lived
-- here; this adds the choice itself. Rows answered before this column exists simply have
-- no choice, and the card treats them as answered without a marked option.

alter table public.answers add column if not exists choice int;
