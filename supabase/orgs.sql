-- Organisations (schools, colleges, companies): login IDs and passwords made on the admin page,
-- which work between two dates. Run after setup.sql, admin.sql and about-you.sql, then deploy
-- supabase/functions/orgs, which makes the logins and new passwords.
--
-- A login is an ordinary email-and-password account. Its address is made from the ID, such as
-- ghss-001@org.makershop.in, and no mail is ever sent to it.

create table public.orgs (
  code text primary key check (code ~ '^[A-Z][A-Z0-9]{1,9}$'), -- the start of every ID, so it never changes
  name text not null check (char_length(name) between 1 and 80),
  course boolean not null default false, -- false: the simulator only
  starts_on date not null,
  ends_on date not null, -- the last day it works, in India
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create table public.org_logins (
  login text primary key check (login ~ '^[A-Z][A-Z0-9]{1,9}-[0-9]{3}$'),
  user_id uuid not null unique references auth.users on delete cascade,
  org text not null references public.orgs (code),
  active boolean not null default true
);
create index org_logins_org on public.org_logins (org);

-- Nobody reads or changes these directly: only the functions below, and the server function (service key).
alter table public.orgs enable row level security;
alter table public.org_logins enable row level security;
revoke all on public.orgs, public.org_logins from anon, authenticated;

-- What the signed-in member's organisation gives them; no row for everyone else. `state` is 'open' or why
-- not: 'early', 'ended', 'off' (switched off), or 'elsewhere' when this sign-in was ended by signing
-- in on another device or by a new password (the browser's token still works for up to an hour).
create function public.my_org()
returns table (login text, name text, course boolean, starts_on date, ends_on date, state text)
language sql stable security definer set search_path = '' as $$
  select l.login, o.name, o.course, o.starts_on, o.ends_on,
         case
           when not exists (select 1 from auth.sessions s where s.user_id = l.user_id and s.id::text = (select auth.jwt()) ->> 'session_id') then 'elsewhere'
           when not (l.active and o.active) then 'off'
           when (now() at time zone 'Asia/Kolkata')::date < o.starts_on then 'early'
           when (now() at time zone 'Asia/Kolkata')::date > o.ends_on then 'ended'
           else 'open'
         end
  from public.org_logins l
  join public.orgs o on o.code = l.org
  where l.user_id = (select auth.uid());
$$;

-- Admin page: every organisation, newest first.
create function public.admin_orgs()
returns table (code text, name text, course boolean, starts_on date, ends_on date, active boolean, logins integer, used integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.must_be_admin();
  return query
    select o.code, o.name, o.course, o.starts_on, o.ends_on, o.active, count(l.login)::integer, count(u.last_sign_in_at)::integer
    from public.orgs o
    left join public.org_logins l on l.org = o.code
    left join auth.users u on u.id = l.user_id
    group by o.code
    order by o.created_at desc;
end $$;

-- Admin page: one organisation's logins.
create function public.admin_org_logins(which text)
returns table (login text, name text, active boolean, last_sign_in timestamptz, lessons_done integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.must_be_admin();
  return query
    select l.login, p.child_name, l.active, u.last_sign_in_at,
           (select count(*)::integer from public.progress g where g.user_id = l.user_id and g.done)
    from public.org_logins l
    join auth.users u on u.id = l.user_id
    left join public.profiles p on p.user_id = l.user_id
    where l.org = which
    order by l.login;
end $$;

create function public.admin_set_org(which text, title text, with_course boolean, first_day date, last_day date, is_on boolean)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.must_be_admin();
  update public.orgs
     set name = btrim(title), course = with_course, starts_on = first_day, ends_on = last_day, active = is_on
   where code = which;
  if not found then
    raise exception 'No such organisation';
  end if;
end $$;

create function public.admin_set_login(which text, is_on boolean)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.must_be_admin();
  update public.org_logins set active = is_on where login = which;
  if not found then
    raise exception 'No such login';
  end if;
end $$;

revoke execute on function public.my_org(), public.admin_orgs(), public.admin_org_logins(text),
  public.admin_set_org(text, text, boolean, date, date, boolean), public.admin_set_login(text, boolean) from public, anon;
grant execute on function public.my_org(), public.admin_orgs(), public.admin_org_logins(text),
  public.admin_set_org(text, text, boolean, date, date, boolean), public.admin_set_login(text, boolean) to authenticated;

-- The admin page's learner list leaves these logins out: they are listed under their organisation.
create or replace function public.admin_learners()
returns table (user_id uuid, email text, name text, age smallint, learner_type text, institution text,
               teacher boolean, joined timestamptz, last_sign_in timestamptz, lessons_done integer,
               last_active timestamptz, courses text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.must_be_admin();
  return query
    select u.id, u.email::text, p.child_name, p.age, p.learner_type, p.institution,
           exists (select 1 from public.teachers t where t.user_id = u.id),
           u.created_at, u.last_sign_in_at,
           (select count(*)::integer from public.progress g where g.user_id = u.id and g.done),
           (select max(g.updated_at) from public.progress g where g.user_id = u.id),
           coalesce((select array_agg(distinct b.course_id) from public.purchases b where b.user_id = u.id and b.status = 'paid'), '{}')
    from auth.users u
    left join public.profiles p on p.user_id = u.id
    where not exists (select 1 from public.org_logins l where l.user_id = u.id)
    order by u.created_at desc;
end $$;

-- A login belongs to its organisation, so the person using it cannot delete it.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if exists (select 1 from public.teachers where user_id = auth.uid()) then
    raise exception 'Teacher accounts are removed by the site owner';
  end if;
  if exists (select 1 from public.org_logins where user_id = auth.uid()) then
    raise exception 'This login is removed by your school or organisation';
  end if;
  delete from auth.users where id = auth.uid();
end $$;
