begin;
select plan(6);

insert into auth.users (id, email, instance_id, aud, role)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@test.dev',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bob@test.dev',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

insert into recurring_rules (household_id, category_id, label, amount_cents, day_of_month, start_month)
select hm.household_id, c.id, 'Rent', 800000, 1, '2026-06-01'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Rent'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select public.ensure_recurring_materialized('2026-07-01');

-- Delete the materialized July rent expense the way a client would: a plain
-- delete against expenses, no special RPC.
delete from expenses
where recurring_rule_id is not null
  and occurred_on >= '2026-07-01' and occurred_on < '2026-08-01';

select is(
  (select count(*)::int from recurring_dismissals),
  1,
  'deleting a materialized expense writes a tombstone'
);

select is(
  (select public.ensure_recurring_materialized('2026-07-01')),
  0,
  'a dismissed (rule, month) does not re-materialize'
);

select is(
  (select count(*)::int from expenses where occurred_on >= '2026-07-01' and occurred_on < '2026-08-01'),
  0,
  'the deleted rent expense stays gone'
);

select is(
  (select public.ensure_recurring_materialized('2026-08-01')),
  1,
  'a tombstone for one month does not suppress the rule in other months'
);

-- Delete a non-recurring expense; must not add a tombstone.
insert into expenses (household_id, category_id, amount_cents, occurred_on)
select hm.household_id, c.id, 3000, '2026-08-15'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Groceries'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

delete from expenses where category_id = (
  select c.id from categories c
  join household_members hm on hm.household_id = c.household_id
  where hm.user_id = '11111111-1111-1111-1111-111111111111' and c.name = 'Groceries'
) and amount_cents = 3000;

select is(
  (select count(*)::int from recurring_dismissals),
  1,
  'deleting a non-recurring expense creates no tombstone'
);

-- Act as Bob: he must not see Alice's tombstone under RLS.
set local request.jwt.claims to '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select is(
  (select count(*)::int from recurring_dismissals),
  0,
  'a household cannot see another household''s tombstones'
);

select * from finish();
rollback;
