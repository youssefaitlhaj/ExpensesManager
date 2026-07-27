begin;
select plan(7);

insert into auth.users (id, email, instance_id, aud, role)
values ('11111111-1111-1111-1111-111111111111', 'alice@test.dev',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

insert into recurring_rules (household_id, category_id, label, amount_cents, day_of_month, start_month)
select hm.household_id, c.id, 'Rent', 800000, 1, '2026-06-01'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Rent'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (select public.ensure_recurring_materialized('2026-07-01')),
  1,
  'materializes one expense for an active rule'
);

select is(
  (select public.ensure_recurring_materialized('2026-07-01')),
  0,
  'is idempotent — a second call inserts nothing'
);

select is(
  (select count(*)::int from expenses where occurred_on >= '2026-07-01' and occurred_on < '2026-08-01'),
  1,
  'still exactly one rent expense after two calls'
);

-- The protect_audit_fields trigger force-sets created_by from auth.uid() on
-- insert; since ensure_recurring_materialized runs security invoker, auth.uid()
-- resolves to the calling user here and the trigger must not leave it null.
select is(
  (select created_by from expenses
   where occurred_on >= '2026-07-01' and occurred_on < '2026-08-01'),
  '11111111-1111-1111-1111-111111111111'::uuid,
  'materialized expense is attributed to the calling user'
);

select is(
  (select public.ensure_recurring_materialized('2026-08-01')),
  1,
  'materializes again in the following month'
);

-- A rule that ended before the month must not materialize.
update recurring_rules set end_month = '2026-08-01';
select is(
  (select public.ensure_recurring_materialized('2026-09-01')),
  0,
  'does not materialize past a rule end month'
);

-- An inactive rule must not materialize.
update recurring_rules set end_month = null, is_active = false;
select is(
  (select public.ensure_recurring_materialized('2026-10-01')),
  0,
  'does not materialize an inactive rule'
);

select * from finish();
rollback;
