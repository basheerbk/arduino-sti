-- "About you" on the setup screen: what the learner does (a list), their age (a number) and, if
-- they like, their school, college or workplace. Run after setup.sql and admin.sql.

alter table public.profiles
  drop constraint under18_needs_guardian,
  drop column age_group,
  add column learner_type text check (learner_type in ('school', 'college', 'professional', 'hobbyist', 'teacher', 'parent')),
  add column age smallint check (age between 5 and 99),
  add column institution text check (char_length(institution) between 1 and 80),
  -- Under 18 only with a parent's or guardian's agreement.
  add constraint under18_needs_guardian check (age is null or age >= 18 or guardian_ok);

-- The admin page's learner list gains the new answers.
drop function public.admin_learners();
create function public.admin_learners()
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
    order by u.created_at desc;
end $$;
revoke execute on function public.admin_learners() from public, anon;
grant execute on function public.admin_learners() to authenticated;
