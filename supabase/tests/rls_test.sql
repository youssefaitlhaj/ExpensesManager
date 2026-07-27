begin;
select plan(9);

-- Two users, provisioned by the signup trigger.
insert into auth.users (id, email, instance_id, aud, role)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@test.dev',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bob@test.dev',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

select is(
  (select count(*)::int from households),
  2,
  'signup trigger creates one household per user'
);

select is(
  (select count(*)::int from categories
   where household_id = (select household_id from household_members
                         where user_id = '11111111-1111-1111-1111-111111111111')),
  8,
  'signup trigger seeds eight starter categories'
);

select is(
  (select count(*)::int from household_settings),
  2,
  'signup trigger creates settings for each household'
);

-- Capture Bob's household_id/category_id now, while still superuser. Alice
-- legitimately cannot see Bob's rows under RLS, so this cannot be re-queried
-- later as Alice -- it simulates an attacker who already knows the target id
-- and is trying to write into it directly.
create temporary table bob_target as
select hm.household_id, c.id as category_id
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Rent'
where hm.user_id = '22222222-2222-2222-2222-222222222222';

grant select on bob_target to authenticated;

-- Act as Alice.
set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select is(
  (select count(*)::int from households),
  1,
  'Alice sees only her own household'
);

select is(
  (select count(*)::int from categories),
  8,
  'Alice sees only her own categories'
);

-- Insert an expense in Alice's household.
insert into expenses (household_id, category_id, amount_cents, occurred_on)
select hm.household_id, c.id, 5000, current_date
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Groceries'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is((select count(*)::int from expenses), 1, 'Alice can insert into her household');

-- Writing into Bob's household must be rejected by the WITH CHECK clause.
select throws_ok(
  $$insert into expenses (household_id, category_id, amount_cents, occurred_on)
    select household_id, category_id, 5000, current_date from bob_target$$,
  '42501',
  null,
  'Alice cannot insert into another household'
);

-- Act as Bob.
set local request.jwt.claims to '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select is((select count(*)::int from expenses), 0, 'Bob cannot read Alice''s expenses');

select is(
  (select count(*)::int from household_settings),
  1,
  'Bob sees only his own settings'
);

select * from finish();
rollback;
