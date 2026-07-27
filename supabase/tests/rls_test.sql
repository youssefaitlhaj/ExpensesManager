begin;
select plan(17);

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

-- Regression guard (Finding 1 fix): a third signup, after tightening
-- household_members' policies to select/delete only, must still be fully
-- provisioned -- handle_new_user() is security definer and bypasses RLS.
insert into auth.users (id, email, instance_id, aud, role)
values ('33333333-3333-3333-3333-333333333333', 'carol@test.dev',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

select ok(
  (
    select count(*) = 1
    from household_members hm
    join household_settings hs on hs.household_id = hm.household_id and hs.save_percent = 60
    where hm.user_id = '33333333-3333-3333-3333-333333333333'
      and (select count(*) from categories where household_id = hm.household_id) = 8
  ),
  'signup trigger still provisions household/membership/settings(save_percent=60)/8 categories after the household_members policy change'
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

-- Finding 1 (CRITICAL) regression guard: Alice cannot insert herself into
-- Bob's household_members, even though she'd be inserting a row "about
-- herself" (user_id = her own uid). No INSERT policy exists at all now.
select throws_ok(
  $$insert into household_members (household_id, user_id, role)
    select household_id, '11111111-1111-1111-1111-111111111111', 'owner' from bob_target$$,
  '42501',
  null,
  'Alice cannot insert herself into another household'
);

-- Finding 1 regression guard: Alice cannot UPDATE her own membership row to
-- point at Bob's household either. No UPDATE policy exists, so the update
-- matches zero candidate rows (silently), rather than throwing -- assert the
-- row is unchanged afterward.
update household_members
set household_id = (select household_id from bob_target)
where user_id = '11111111-1111-1111-1111-111111111111';

select isnt(
  (select household_id from household_members where user_id = '11111111-1111-1111-1111-111111111111'),
  (select household_id from bob_target),
  'Alice cannot update her membership to point at another household'
);

-- Finding 2 regression guard: created_by must be forced to the caller's own
-- uid, not whatever the client sends.
insert into expenses (household_id, category_id, amount_cents, occurred_on, created_by)
select hm.household_id, c.id, 1500, current_date, '22222222-2222-2222-2222-222222222222'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Dining'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (select created_by from expenses where amount_cents = 1500),
  '11111111-1111-1111-1111-111111111111'::uuid,
  'created_by is forced to the inserting user, not a client-supplied value'
);

-- Finding 3 regression guard: an expense cannot reference a category that
-- belongs to a different household, even inside Alice's own household_id.
select throws_ok(
  $$insert into expenses (household_id, category_id, amount_cents, occurred_on)
    select hm.household_id, bt.category_id, 2500, current_date
    from household_members hm, bob_target bt
    where hm.user_id = '11111111-1111-1111-1111-111111111111'$$,
  '23503',
  null,
  'an expense cannot reference a category from another household'
);

-- Regression guard the earlier review found missing: Alice cannot UPDATE one
-- of her own expenses to move it into another household. household_id and
-- category_id are both moved to Bob's (a valid pairing under the new
-- composite FK), isolating this failure to the RLS WITH CHECK clause.
select throws_ok(
  $$update expenses
    set household_id = (select household_id from bob_target),
        category_id = (select category_id from bob_target)
    where household_id in (
      select household_id from household_members
      where user_id = '11111111-1111-1111-1111-111111111111'
    )$$,
  '42501',
  null,
  'Alice cannot update her own expense to move it into another household'
);

-- Finding 1 regression guard: Alice's DELETE against Bob's household_members
-- row affects zero rows (no exception -- it is simply not in her visible
-- delete scope). Verified from Bob's own session below.
delete from household_members where user_id = '22222222-2222-2222-2222-222222222222';

-- Finding 1: Alice CAN still delete her own membership row (leaving a
-- household must keep working). Run last in Alice's session since it
-- revokes her access to everything else.
delete from household_members where user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (select count(*)::int from household_members where user_id = '11111111-1111-1111-1111-111111111111'),
  0,
  'Alice can delete her own membership row (leaving a household)'
);

-- Act as Bob.
set local request.jwt.claims to '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select is((select count(*)::int from expenses), 0, 'Bob cannot read Alice''s expenses');

select is(
  (select count(*)::int from household_settings),
  1,
  'Bob sees only his own settings'
);

select is(
  (select count(*)::int from household_members where user_id = '22222222-2222-2222-2222-222222222222'),
  1,
  'Alice''s delete attempt against Bob''s membership row affected zero rows'
);

select * from finish();
rollback;
