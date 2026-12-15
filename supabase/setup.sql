-- Run once in the Supabase SQL editor of the course project.
-- Every table has row level security: a family sees only its own records.

create table public.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  child_name text not null check (char_length(child_name) between 1 and 40),
  updated_at timestamptz not null default now()
);

create table public.progress (
  user_id uuid not null references auth.users on delete cascade,
  lesson_id text not null check (lesson_id ~ '^c[0-9]{2}$'),
  done boolean not null default false,
  at_seconds integer not null default 0 check (at_seconds >= 0),
  score smallint check (score between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

-- Teachers are added by hand, by the project owner only (there is no insert rule).
create table public.teachers (
  user_id uuid primary key references auth.users on delete cascade
);

alter table public.profiles enable row level security;
alter table public.progress enable row level security;
alter table public.teachers enable row level security;

create policy "see own teacher row" on public.teachers for select to authenticated
  using (user_id = (select auth.uid()));

create policy "own profile" on public.profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "teachers read profiles" on public.profiles for select to authenticated
  using (exists (select 1 from public.teachers t where t.user_id = (select auth.uid())));

create policy "own progress" on public.progress for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "teachers read progress" on public.progress for select to authenticated
  using (exists (select 1 from public.teachers t where t.user_id = (select auth.uid())));

revoke all on public.profiles, public.progress, public.teachers from anon;

-- To make yourself a teacher, sign in on the site once, then run (with your own email):
--   insert into public.teachers select id from auth.users where email = 'you@example.com';

-- Account setup and consent (added after the first version).
alter table public.profiles
  add column age_group text check (age_group in ('under18','adult')),
  add column guardian_ok boolean not null default false,
  add column notice_version text,
  add column notice_accepted_at timestamptz,
  add constraint under18_needs_guardian check (age_group is distinct from 'under18' or guardian_ok);

-- The server sets the time of acceptance, so a browser cannot choose or erase it.
create function public.stamp_notice() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.notice_version is null then
    new.notice_accepted_at := null;
  elsif tg_op = 'UPDATE' and new.notice_version is not distinct from old.notice_version then
    new.notice_accepted_at := old.notice_accepted_at;
  else
    new.notice_accepted_at := now();
  end if;
  return new;
end $$;
create trigger stamp_notice before insert or update on public.profiles
  for each row execute function public.stamp_notice();

-- The newest change wins: an older device cannot overwrite a newer video position or "done".
create function public.keep_newest() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := least(new.updated_at, now());
  if tg_op = 'UPDATE' then
    if new.updated_at < old.updated_at then
      new.done := old.done;
      new.at_seconds := old.at_seconds;
      new.updated_at := old.updated_at;
    end if;
    new.score := greatest(new.score, old.score);
  end if;
  return new;
end $$;
create trigger keep_newest before insert or update on public.progress
  for each row execute function public.keep_newest();

-- Payments. Only the payment function (service key) writes here.
create table public.purchases (
  order_id text primary key,
  user_id uuid references auth.users (id) on delete set null,
  payment_id text unique,
  amount integer not null check (amount > 0),
  status text not null default 'created' check (status in ('created', 'paid')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index purchases_user on public.purchases (user_id);
alter table public.purchases enable row level security;
revoke insert, update, delete on public.purchases from anon, authenticated;
create policy "read own purchases" on public.purchases for select to authenticated using (user_id = (select auth.uid()));

-- Profile page (added 2026-12-15): feedback, and learners deleting their own account.
create table public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  message text not null check (char_length(message) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index feedback_user on public.feedback (user_id);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon;
revoke update, delete on public.feedback from authenticated;
create policy "send own feedback" on public.feedback for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Profile, progress and feedback go with the account (on delete cascade); payment records stay,
-- without the person (on delete set null). Teachers are removed by the owner.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if exists (select 1 from public.teachers where user_id = auth.uid()) then
    raise exception 'Teacher accounts are removed by the site owner';
  end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Courses (added 2026-12-15): one row per course with its price; each purchase is for one course.
-- Change a price in Supabase > Table editor > courses > price_inr (whole rupees, 0 = free).
-- was_inr is an earlier price shown struck out: set it only if the course really sold at that price.
create table public.courses (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  title text not null,
  price_inr integer not null default 0 check (price_inr >= 0),
  was_inr integer check (was_inr is null or was_inr > price_inr),
  status text not null default 'live' check (status in ('live', 'soon', 'hidden')),
  created_at timestamptz not null default now()
);
alter table public.courses enable row level security;
revoke insert, update, delete on public.courses from anon, authenticated;
create policy "anyone reads shown courses" on public.courses for select to anon, authenticated using (status <> 'hidden');
insert into public.courses (id, title, price_inr) values ('arduino', 'Arduino and IoT Foundations', 1);
alter table public.purchases add column course_id text not null default 'arduino' references public.courses (id);
create index purchases_user_course on public.purchases (user_id, course_id);
-- Shown beside the price, such as 'incl. GST' (only if you charge GST). Empty shows 'one payment'.
alter table public.courses add column price_note text check (char_length(price_note) <= 24);
