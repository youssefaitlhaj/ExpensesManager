-- The 0016 trigger: editing a rule rewrites the expenses it already generated
-- for this month and later, and leaves earlier months alone.
begin;
select plan(7);

insert into auth.users (id, email, instance_id, aud, role)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@test.dev',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

-- Anchored on the clock, since the trigger's cut is the current month.
create temp view months as
select date_trunc('month', current_date)::date as this_month,
       (date_trunc('month', current_date) - interval '1 month')::date as last_month,
       (date_trunc('month', current_date) + interval '1 month')::date as next_month;

insert into recurring_rules (household_id, category_id, label, amount_cents, day_of_month, start_month)
select hm.household_id, c.id, 'Rent', 800000, 1, (select last_month from months)
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Rent'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select public.ensure_recurring_materialized((select last_month from months));
select public.ensure_recurring_materialized((select this_month from months));
select public.ensure_recurring_materialized((select next_month from months));

select is(
  (select count(*)::int from expenses where recurring_rule_id is not null),
  3,
  'three months of rent are materialized'
);

update recurring_rules set amount_cents = 850000 where label = 'Rent';

select is(
  (select amount_cents from expenses
   where recurring_rule_id is not null and occurred_on >= (select this_month from months)
     and occurred_on < (select next_month from months)),
  850000::bigint,
  'this month follows the new amount'
);

select is(
  (select amount_cents from expenses
   where recurring_rule_id is not null and occurred_on >= (select next_month from months)),
  850000::bigint,
  'next month follows the new amount'
);

select is(
  (select amount_cents from expenses
   where recurring_rule_id is not null and occurred_on < (select this_month from months)),
  800000::bigint,
  'last month keeps what was actually spent'
);

-- A new label and day move with it; the day stays inside its own month.
update recurring_rules set label = 'Rent (new lease)', day_of_month = 5 where label = 'Rent';

select is(
  (select label from expenses
   where recurring_rule_id is not null and occurred_on >= (select this_month from months)
   order by occurred_on limit 1),
  'Rent (new lease)',
  'the label follows the rule'
);

select is(
  (select occurred_on from expenses
   where recurring_rule_id is not null and occurred_on >= (select this_month from months)
   order by occurred_on limit 1),
  (select this_month + 4 from months),
  'the date moves to the rule day within the same month'
);

-- Deactivating changes which months the rule generates, not what a generated
-- expense says; rewriting or deleting here would tombstone those months.
update recurring_rules set is_active = false where label = 'Rent (new lease)';

select is(
  (select count(*)::int from expenses where recurring_rule_id is not null),
  3,
  'deactivating a rule leaves materialized expenses untouched'
);

select * from finish();
rollback;
