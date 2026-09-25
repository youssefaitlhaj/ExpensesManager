-- 0017: rules that repeat every N days, weeks, months or years.
begin;
select plan(17);

insert into auth.users (id, email, instance_id, aud, role)
values ('11111111-1111-1111-1111-111111111111', 'alice@test.dev',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

-- ---------------------------------------------------------------------
-- The occurrence arithmetic on its own.
-- ---------------------------------------------------------------------

select results_eq(
  $$ select * from public.recurring_occurrences('month', 3, '2026-01-31', '2026-04-01') $$,
  $$ values ('2026-04-30'::date) $$,
  'every 3 months lands three months on, clamped to a shorter month'
);

select is_empty(
  $$ select * from public.recurring_occurrences('month', 3, '2026-01-31', '2026-03-01') $$,
  'every 3 months skips the months in between'
);

select results_eq(
  $$ select * from public.recurring_occurrences('day', 10, '2026-01-25', '2026-02-01') $$,
  $$ values ('2026-02-04'::date), ('2026-02-14'::date), ('2026-02-24'::date) $$,
  'every 10 days carries across the month boundary from the start date'
);

select results_eq(
  $$ select * from public.recurring_occurrences('week', 2, '2026-03-02', '2026-03-01') $$,
  $$ values ('2026-03-02'::date), ('2026-03-16'::date), ('2026-03-30'::date) $$,
  'every 2 weeks starts on the start date itself'
);

select is_empty(
  $$ select * from public.recurring_occurrences('day', 1, '2026-03-02', '2026-02-01') $$,
  'nothing before the start date'
);

select results_eq(
  $$ select * from public.recurring_occurrences('year', 1, '2024-02-29', '2027-02-01') $$,
  $$ values ('2027-02-28'::date) $$,
  'a yearly rule on 29 Feb falls back to the 28th'
);

-- ---------------------------------------------------------------------
-- Materialization and the derived columns.
-- ---------------------------------------------------------------------

insert into recurring_rules (household_id, category_id, label, amount_cents, repeat_unit, repeat_every, start_date)
select hm.household_id, c.id, 'Cleaner', 5000, 'day', 10, '2026-01-25'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Rent'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select results_eq(
  $$ select start_month, day_of_month from recurring_rules where label = 'Cleaner' $$,
  $$ values ('2026-01-01'::date, 25) $$,
  'start_month and day_of_month are derived from start_date'
);

select is(
  (select public.ensure_recurring_materialized('2026-02-01')),
  3,
  'materializes every charge in the month'
);

select is(
  (select public.ensure_recurring_materialized('2026-02-01')),
  0,
  'and stays idempotent'
);

delete from expenses where label = 'Cleaner' and occurred_on = '2026-02-14';
select public.ensure_recurring_materialized('2026-02-01');

select is(
  (select array_agg(occurred_on order by occurred_on) from expenses where label = 'Cleaner'),
  array['2026-02-04', '2026-02-24']::date[],
  'deleting one charge dismisses that date only'
);

update expenses set occurred_on = '2026-02-25' where label = 'Cleaner' and occurred_on = '2026-02-24';
select public.ensure_recurring_materialized('2026-02-01');

select is(
  (select array_agg(occurred_on order by occurred_on) from expenses where label = 'Cleaner'),
  array['2026-02-04', '2026-02-25']::date[],
  'a charge moved to another day is not generated again on its old date'
);

-- An old-style write, speaking only start_month and day_of_month, still works.
insert into recurring_rules (household_id, category_id, label, amount_cents, day_of_month, start_month)
select hm.household_id, c.id, 'Rent', 800000, 31, '2026-01-01'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Rent'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select results_eq(
  $$ select repeat_unit, repeat_every, start_date from recurring_rules where label = 'Rent' $$,
  $$ values ('month'::text, 1, '2026-01-31'::date) $$,
  'a rule written the old way is monthly, from start_month + day_of_month'
);

select public.ensure_recurring_materialized('2026-04-01');

select is(
  (select occurred_on from expenses where label = 'Rent'),
  '2026-04-30'::date,
  'a monthly rule on the 31st lands on the 30th in April'
);

-- A monthly charge moved within its month still counts as that month's charge.
update expenses set occurred_on = '2026-04-10' where label = 'Rent';
select public.ensure_recurring_materialized('2026-04-01');

select is(
  (select count(*)::int from expenses where label = 'Rent'),
  1,
  'a monthly rule still charges once a month'
);

-- ---------------------------------------------------------------------
-- Changing the schedule regenerates this month onward.
-- ---------------------------------------------------------------------

create temp view months as
select date_trunc('month', current_date)::date as this_month,
       (date_trunc('month', current_date) - interval '1 month')::date as last_month;

insert into recurring_rules (household_id, category_id, label, amount_cents, repeat_unit, repeat_every, start_date)
select hm.household_id, c.id, 'Gym', 3000, 'week', 1, (select last_month from months)
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Rent'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select public.ensure_recurring_materialized((select last_month from months));
select public.ensure_recurring_materialized((select this_month from months));

create temp table gym_last_month as
select count(*)::int as n from expenses
where label = 'Gym' and occurred_on < (select this_month from months);

update recurring_rules set repeat_unit = 'month' where label = 'Gym';

select is(
  (select count(*)::int from expenses
   where label = 'Gym' and occurred_on >= (select this_month from months)),
  1,
  'weekly to monthly leaves one charge this month'
);

select is(
  (select count(*)::int from expenses
   where label = 'Gym' and occurred_on < (select this_month from months)),
  (select n from gym_last_month),
  'last month keeps the charges that actually happened'
);

select is(
  (select count(*)::int from recurring_dismissals d
   join recurring_rules r on r.id = d.recurring_rule_id
   where r.label = 'Gym'),
  0,
  'regenerating writes no tombstones'
);

select * from finish();
rollback;
