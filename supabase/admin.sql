-- The admin page (admin.makershop.in, added 2026-12-20). Run after setup.sql.
-- Admins are added by hand, by the project owner only (there is no insert rule):
--   insert into public.admins select id from auth.users where email = 'you@example.com';
-- The page reads only through the functions below. Each one first checks that the caller is an admin,
-- so no table gets a wider read rule, and a teacher or learner calling them gets an error.

create table public.admins (
  user_id uuid primary key references auth.users on delete cascade
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;

create function public.must_be_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Not an admin' using errcode = '42501';
  end if;
end $$;

-- Every account, newest first: who they are, how far they got and what they bought.
create function public.admin_learners()
returns table (user_id uuid, email text, name text, age_group text, teacher boolean, joined timestamptz,
               last_sign_in timestamptz, lessons_done integer, last_active timestamptz, courses text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.must_be_admin();
  return query
    select u.id, u.email::text, p.child_name, p.age_group,
           exists (select 1 from public.teachers t where t.user_id = u.id),
           u.created_at, u.last_sign_in_at,
           (select count(*)::integer from public.progress g where g.user_id = u.id and g.done),
           (select max(g.updated_at) from public.progress g where g.user_id = u.id),
           coalesce((select array_agg(distinct b.course_id) from public.purchases b where b.user_id = u.id and b.status = 'paid'), '{}')
    from auth.users u
    left join public.profiles p on p.user_id = u.id
    order by u.created_at desc;
end $$;

-- One learner's lessons.
create function public.admin_progress(learner uuid)
returns table (lesson_id text, done boolean, score smallint, at_seconds integer, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.must_be_admin();
  return query
    select g.lesson_id, g.done, g.score, g.at_seconds, g.updated_at
    from public.progress g where g.user_id = learner order by g.lesson_id;
end $$;

-- Every payment, newest first. amount is in paise, as Razorpay gives it. 'created' means the
-- checkout was opened but never paid.
create function public.admin_purchases()
returns table (order_id text, payment_id text, email text, name text, course_id text, amount integer,
               status text, created_at timestamptz, paid_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.must_be_admin();
  return query
    select b.order_id, b.payment_id, u.email::text, p.child_name, b.course_id, b.amount, b.status, b.created_at, b.paid_at
    from public.purchases b
    left join auth.users u on u.id = b.user_id
    left join public.profiles p on p.user_id = b.user_id
    order by b.created_at desc;
end $$;

-- Every course, hidden ones too.
create function public.admin_courses()
returns table (id text, title text, price_inr integer, was_inr integer, price_note text, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.must_be_admin();
  return query select c.id, c.title, c.price_inr, c.was_inr, c.price_note, c.status from public.courses c order by c.created_at;
end $$;

-- Changes a course's price, struck-out earlier price, note and status. The table's own checks still
-- apply (was_inr above price_inr, a note of 24 letters at most, live / soon / hidden).
create function public.admin_set_course(course text, price integer, was integer, note text, shown text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.must_be_admin();
  update public.courses
     set price_inr = price, was_inr = was, price_note = nullif(btrim(note), ''), status = shown
   where id = course;
  if not found then
    raise exception 'No such course';
  end if;
end $$;

revoke execute on function public.is_admin(), public.must_be_admin(), public.admin_learners(), public.admin_progress(uuid),
  public.admin_purchases(), public.admin_courses(), public.admin_set_course(text, integer, integer, text, text) from public, anon;
grant execute on function public.is_admin(), public.admin_learners(), public.admin_progress(uuid),
  public.admin_purchases(), public.admin_courses(), public.admin_set_course(text, integer, integer, text, text) to authenticated;
-- Supabase gives signed-in users every new function; the check itself needs no outside callers.
revoke execute on function public.must_be_admin() from authenticated;
