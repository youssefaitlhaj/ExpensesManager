begin;
select plan(8);

insert into auth.users (id, email, instance_id, aud, role)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@test.dev',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bob@test.dev',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

-- Bob lends money while we are still superuser, so Alice can later try to
-- repay it by id -- an attacker who already knows the uuid.
insert into debts (household_id, direction, person, amount_cents, currency, occurred_on)
select hm.household_id, 'lent', 'Sam', 10000, 'EUR', '2026-11-01'
from household_members hm
where hm.user_id = '22222222-2222-2222-2222-222222222222';

create temporary table bob_debt as
select d.id as debt_id, d.household_id
from debts d
join household_members hm on hm.household_id = d.household_id
where hm.user_id = '22222222-2222-2222-2222-222222222222';

grant select on bob_debt to authenticated;

-- Act as Alice.
set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select is((select count(*)::int from debts), 0, 'Alice cannot read another household''s debts');

insert into debts (household_id, direction, person, amount_cents, currency, occurred_on)
select hm.household_id, 'borrowed', 'Mum', 50000, 'GBP', '2026-10-05'
from household_members hm
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is((select count(*)::int from debts), 1, 'Alice can record money she borrowed');

select is(
  (select created_by from debts limit 1),
  '11111111-1111-1111-1111-111111111111'::uuid,
  'created_by is set by the database'
);

-- A repayment pointing at Bob's debt with Alice's household fails the
-- composite key; with Bob's household it fails RLS.
select throws_ok(
  $$insert into debt_repayments (household_id, debt_id, amount_cents, occurred_on)
    select hm.household_id, (select debt_id from bob_debt), 1000, '2026-11-02'
    from household_members hm where hm.user_id = '11111111-1111-1111-1111-111111111111'$$,
  '23503',
  null,
  'Alice cannot repay another household''s debt'
);

insert into debt_repayments (household_id, debt_id, amount_cents, occurred_on)
select household_id, id, 20000, '2026-11-05' from debts;

select is((select sum(amount_cents)::int from debt_repayments), 20000, 'Alice can record a part repayment');

select throws_ok(
  $$insert into debt_repayments (household_id, debt_id, amount_cents, occurred_on)
    select household_id, id, 30001, '2026-11-20' from debts$$,
  '23514',
  'repayments exceed the amount owed',
  'Repayments cannot add up to more than the amount'
);

select throws_ok(
  $$update debts set amount_cents = 19999$$,
  '23514',
  'amount is less than what has been paid back',
  'The amount cannot drop below what has been paid back'
);

insert into debt_repayments (household_id, debt_id, amount_cents, occurred_on)
select household_id, id, 30000, '2026-11-20' from debts;

select is((select sum(amount_cents)::int from debt_repayments), 50000, 'Paying back the rest settles it exactly');

select * from finish();
rollback;
