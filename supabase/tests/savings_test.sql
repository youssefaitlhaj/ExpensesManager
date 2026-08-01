begin;
select plan(11);

insert into auth.users (id, email, instance_id, aud, role)
values ('11111111-1111-1111-1111-111111111111', 'alice@test.dev',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

-- Two months of salary at 5000.00, default 60% save.
insert into monthly_salaries (household_id, month, amount_cents)
select hm.household_id, m.month, 500000
from household_members hm
cross join (values ('2026-06-01'::date), ('2026-07-01'::date)) as m(month)
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.savings_balance('2026-06-01') ->> 'accrued_cents')::bigint,
  300000::bigint,
  'accrues 60 percent of an unspent month'
);

select is(
  (public.savings_balance('2026-07-01') ->> 'accrued_cents')::bigint,
  600000::bigint,
  'accumulates across months'
);

select is(
  (public.savings_balance('2026-06-01') ->> 'accrued_cents')::bigint,
  300000::bigint,
  'a past month does not include later months'
);

-- Spend 1000.00 in June: remaining 4000.00, save 2400.00.
insert into expenses (household_id, category_id, amount_cents, occurred_on)
select hm.household_id, c.id, 100000, '2026-06-15'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Groceries'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.savings_balance('2026-07-01') ->> 'accrued_cents')::bigint,
  540000::bigint,
  'spending reduces the month it belongs to'
);

select is(
  (public.savings_balance('2026-07-01') ->> 'current_month_cents')::bigint,
  300000::bigint,
  'reports this month''s contribution separately'
);

-- A manual entry and a withdrawal.
insert into savings_entries (household_id, occurred_on, amount_cents, note)
select hm.household_id, v.day, v.cents, v.note
from household_members hm
cross join (values ('2026-06-20'::date, 50000::bigint, 'Bonus'),
                   ('2026-07-05'::date, -20000::bigint, 'Withdrawal')) as v(day, cents, note)
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.savings_balance('2026-07-01') ->> 'manual_cents')::bigint,
  30000::bigint,
  'nets manual deposits against withdrawals'
);

select is(
  (public.savings_balance('2026-06-01') ->> 'manual_cents')::bigint,
  50000::bigint,
  'excludes manual entries dated after the month'
);

select is(
  (public.savings_balance('2026-07-01') ->> 'total_cents')::bigint,
  570000::bigint,
  'totals accrued plus manual'
);

select is(
  (public.savings_balance('2026-07-01') ->> 'avg_monthly_save_cents')::bigint,
  270000::bigint,
  'averages accrued savings over the months with a salary on record'
);

select is(
  (public.savings_balance('2026-06-01') ->> 'avg_monthly_save_cents')::bigint,
  300000::bigint,
  'averages over a single month when only one salary exists'
);

-- Flag Dining as fun spending and add a June expense to it.
update categories set is_fun = true
where household_id = (
  select household_id from household_members
  where user_id = '11111111-1111-1111-1111-111111111111'
)
and name = 'Dining';

insert into expenses (household_id, category_id, amount_cents, occurred_on)
select hm.household_id, c.id, 50000, '2026-06-10'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Dining'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.savings_balance('2026-07-01') ->> 'accrued_cents')::bigint,
  540000::bigint,
  'fun-category spending does not reduce accrued savings'
);

select * from finish();
rollback;
