-- The label added in 0015: its shape, and the recurring materializer writing
-- a rule's label into it rather than into the description.
begin;
select plan(6);

insert into auth.users (id, email, instance_id, aud, role)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@test.dev',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

create temp view groceries as
select hm.household_id, c.id as category_id
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Groceries'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

-- A label is optional: expenses predate the column, so a row without one is
-- the normal case, not an error.
select lives_ok(
  $$insert into expenses (household_id, category_id, amount_cents, occurred_on)
    select household_id, category_id, 1000, '2026-07-02' from groceries$$,
  'an expense without a label is accepted'
);

select lives_ok(
  $$insert into expenses (household_id, category_id, amount_cents, occurred_on, label, note)
    select household_id, category_id, 1000, '2026-07-03', 'Coffee', repeat('x', 1000) from groceries$$,
  'a label and a 1000-character description are accepted'
);

select throws_ok(
  $$insert into expenses (household_id, category_id, amount_cents, occurred_on, label)
    select household_id, category_id, 1000, '2026-07-04', repeat('x', 61) from groceries$$,
  '23514',
  null,
  'a label over 60 characters is rejected'
);

select throws_ok(
  $$insert into expenses (household_id, category_id, amount_cents, occurred_on, label)
    select household_id, category_id, 1000, '2026-07-05', '   ' from groceries$$,
  '23514',
  null,
  'a whitespace-only label is rejected'
);

select throws_ok(
  $$insert into expenses (household_id, category_id, amount_cents, occurred_on, note)
    select household_id, category_id, 1000, '2026-07-06', repeat('x', 1001) from groceries$$,
  '23514',
  null,
  'a description over 1000 characters is rejected'
);

-- A rule's label is the caption of every expense it generates, so it belongs
-- in the label column the donut slices by.
insert into recurring_rules (household_id, category_id, label, amount_cents, day_of_month, start_month)
select hm.household_id, c.id, 'Rent', 800000, 1, '2026-06-01'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Rent'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select public.ensure_recurring_materialized('2026-07-01');

select is(
  (select label from expenses where recurring_rule_id is not null and occurred_on = '2026-07-01'),
  'Rent',
  'materialization writes the rule label into the expense label'
);

select * from finish();
rollback;
