begin;
select plan(17);

insert into auth.users (id, email, instance_id, aud, role)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@test.dev',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bob@test.dev',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

-- Bob gets a project while we are still superuser, so Alice can later try to
-- write into it by id -- simulating an attacker who already knows the uuid.
-- Under RLS Alice can never re-query this herself. It is deliberately named
-- 'Driving licence' too: Alice creating a project of the same name below is
-- what proves the unique index is scoped per household.
insert into projects (household_id, name, target_cents, started_on)
select hm.household_id, 'Driving licence', 800000, '2026-05-01'
from household_members hm
where hm.user_id = '22222222-2222-2222-2222-222222222222';

create temporary table bob_target as
select p.household_id, p.id as project_id
from projects p
join household_members hm on hm.household_id = p.household_id
where hm.user_id = '22222222-2222-2222-2222-222222222222';

grant select on bob_target to authenticated;

-- Act as Alice.
set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select is((select count(*)::int from projects), 0, 'Alice cannot read another household''s projects');

insert into projects (household_id, name, target_cents, started_on)
select hm.household_id, 'Driving licence', 500000, '2026-08-01'
from household_members hm
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (select count(*)::int from projects),
  1,
  'Alice can create a project whose name another household already uses'
);

-- =====================================================================
-- Constraints
-- =====================================================================

select throws_ok(
  $$insert into projects (household_id, name)
    select household_id, 'driving LICENCE' from household_members
    where user_id = '11111111-1111-1111-1111-111111111111'$$,
  '23505',
  null,
  'a duplicate project name is rejected case-insensitively'
);

select throws_ok(
  $$insert into projects (household_id, name)
    select household_id, '   ' from household_members
    where user_id = '11111111-1111-1111-1111-111111111111'$$,
  '23514',
  null,
  'a whitespace-only project name is rejected'
);

select throws_ok(
  $$insert into projects (household_id, name, target_cents)
    select household_id, 'Zero target', 0 from household_members
    where user_id = '11111111-1111-1111-1111-111111111111'$$,
  '23514',
  null,
  'a zero target is rejected -- omit the target instead'
);

insert into projects (household_id, name)
select household_id, 'No target' from household_members
where user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (select target_cents from projects where name = 'No target'),
  null,
  'a project may have no target'
);

insert into project_expenses (household_id, project_id, label, amount_cents, occurred_on)
select p.household_id, p.id, v.label, v.cents, v.day
from projects p
cross join (values ('Registration fee', 120000::bigint, '2026-08-03'::date),
                   ('Theory exam', 30000::bigint, '2026-08-12'::date)) as v(label, cents, day)
where p.name = 'Driving licence';

select is(
  (select sum(amount_cents)::bigint from project_expenses),
  150000::bigint,
  'project expenses accumulate on their project'
);

select throws_ok(
  $$insert into project_expenses (household_id, project_id, label, amount_cents, occurred_on)
    select p.household_id, p.id, 'Free lesson', 0, current_date
    from projects p where p.name = 'Driving licence'$$,
  '23514',
  null,
  'a zero-amount project expense is rejected'
);

select throws_ok(
  $$insert into project_expenses (household_id, project_id, label, amount_cents, occurred_on)
    select p.household_id, p.id, '  ', 5000, current_date
    from projects p where p.name = 'Driving licence'$$,
  '23514',
  null,
  'a whitespace-only label is rejected'
);

-- =====================================================================
-- Isolation
-- =====================================================================

select throws_ok(
  $$insert into project_expenses (household_id, project_id, label, amount_cents, occurred_on)
    select household_id, project_id, 'Sneaky', 5000, current_date from bob_target$$,
  '42501',
  null,
  'Alice cannot add an expense to another household''s project'
);

-- The composite FK guard: even inside her own household_id, Alice cannot
-- point a project expense at a project belonging to someone else.
select throws_ok(
  $$insert into project_expenses (household_id, project_id, label, amount_cents, occurred_on)
    select hm.household_id, bt.project_id, 'Cross household', 5000, current_date
    from household_members hm, bob_target bt
    where hm.user_id = '11111111-1111-1111-1111-111111111111'$$,
  '23503',
  null,
  'a project expense cannot reference a project from another household'
);

select throws_ok(
  $$update projects set household_id = (select household_id from bob_target)
    where name = 'Driving licence'$$,
  '42501',
  null,
  'Alice cannot move her own project into another household'
);

-- Not in her visible scope, so this silently affects zero rows rather than
-- throwing. Verified from Bob's session below.
delete from projects where id in (select project_id from bob_target);

-- Audit fields are server-derived, matching expenses and savings_entries.
insert into project_expenses (household_id, project_id, label, amount_cents, occurred_on, created_by)
select p.household_id, p.id, 'Forged', 7500, current_date,
       '22222222-2222-2222-2222-222222222222'
from projects p where p.name = 'Driving licence';

select is(
  (select created_by from project_expenses where label = 'Forged'),
  '11111111-1111-1111-1111-111111111111'::uuid,
  'created_by is forced to the inserting user, not a client-supplied value'
);

-- =====================================================================
-- The independence guarantee. This is the test that catches someone later
-- wiring project spending back into the monthly numbers.
-- =====================================================================

insert into monthly_salaries (household_id, month, amount_cents)
select household_id, '2026-08-01', 500000 from household_members
where user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.month_dashboard('2026-08-01') ->> 'spent_cents')::bigint,
  0::bigint,
  'project spending is invisible to the dashboard'
);

select is(
  (public.savings_balance('2026-08-01') ->> 'accrued_cents')::bigint,
  300000::bigint,
  'project spending does not reduce savings accrual'
);

-- =====================================================================
-- Cascade
-- =====================================================================

delete from projects where name = 'Driving licence';

select is(
  (select count(*)::int from project_expenses),
  0,
  'deleting a project deletes its expenses'
);

-- Act as Bob.
set local request.jwt.claims to '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select is(
  (select count(*)::int from projects),
  1,
  'Alice''s delete attempt against Bob''s project affected zero rows'
);

select * from finish();
rollback;
