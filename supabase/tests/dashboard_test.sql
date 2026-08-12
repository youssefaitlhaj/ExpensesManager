begin;
select plan(21);

insert into auth.users (id, email, instance_id, aud, role)
values ('11111111-1111-1111-1111-111111111111', 'alice@test.dev',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

-- 5000.00 salary, default 60/40 save/fun split.
insert into monthly_salaries (household_id, month, amount_cents)
select household_id, '2026-07-01', 500000 from household_members
where user_id = '11111111-1111-1111-1111-111111111111';

-- One recurring rent expense (fixed) and two variable groceries expenses.
insert into recurring_rules (household_id, category_id, label, amount_cents, day_of_month, start_month)
select hm.household_id, c.id, 'Rent', 150000, 1, '2026-07-01'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Rent'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select public.ensure_recurring_materialized('2026-07-01');

insert into expenses (household_id, category_id, amount_cents, occurred_on)
select hm.household_id, c.id, v.cents, '2026-07-10'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Groceries'
cross join (values (30000), (20000)) as v(cents)
where hm.user_id = '11111111-1111-1111-1111-111111111111';

-- A budget on Groceries.
insert into budgets (household_id, category_id, month, amount_cents)
select hm.household_id, c.id, '2026-07-01', 60000
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Groceries'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.month_dashboard('2026-07-01') ->> 'salary_cents')::bigint,
  500000::bigint,
  'reports the month salary'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'spent_cents')::bigint,
  200000::bigint,
  'sums all expenses in the month'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'fixed_cents')::bigint,
  150000::bigint,
  'counts recurring expenses as fixed'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'variable_cents')::bigint,
  50000::bigint,
  'counts non-recurring expenses as variable'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'remaining_cents')::bigint,
  290000::bigint,
  'reports what is left after treating the Groceries budget (600.00, above its 500.00 actual) as already committed'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'save_cents')::bigint,
  174000::bigint,
  'sends 60 percent of the projected remainder to saving'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'fun_cents')::bigint,
  116000::bigint,
  'leaves the rest as fun money'
);

select is(
  jsonb_array_length(public.month_dashboard('2026-07-01') -> 'categories'),
  2,
  'includes only categories with spend or a budget'
);

select is(
  (select (c ->> 'budget_cents')::bigint
   from jsonb_array_elements(public.month_dashboard('2026-07-01') -> 'categories') c
   where c ->> 'name' = 'Groceries'),
  60000::bigint,
  'attaches the budget to its category'
);

select is(
  (public.month_dashboard('2026-08-01') ->> 'spent_cents')::bigint,
  0::bigint,
  'reports an empty month as zero rather than null'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'fun_spent_cents')::bigint,
  0::bigint,
  'fun spending is zero when no categories are flagged fun'
);

select is(
  jsonb_array_length(public.month_dashboard('2026-07-01') -> 'fun_categories'),
  0,
  'fun_categories is empty when no categories are flagged fun'
);

select is(
  public.month_dashboard('2026-07-01') -> 'fun_budget_cents',
  'null'::jsonb,
  'fun_budget_cents is null when no override is set'
);

-- A manual fun budget override for July.
insert into fun_budgets (household_id, month, amount_cents)
select household_id, '2026-07-01', 50000 from household_members
where user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.month_dashboard('2026-07-01') ->> 'fun_budget_cents')::bigint,
  50000::bigint,
  'fun_budget_cents reports the manual override once set'
);

select is(
  (public.month_dashboard('2026-08-01') -> 'fun_budget_cents'),
  'null'::jsonb,
  'fun_budget_cents does not leak into a different month'
);

-- Flag Dining as fun spending and add an expense to it.
update categories set is_fun = true
where household_id = (
  select household_id from household_members
  where user_id = '11111111-1111-1111-1111-111111111111'
)
and name = 'Dining';

insert into expenses (household_id, category_id, amount_cents, occurred_on)
select hm.household_id, c.id, 25000, '2026-07-15'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Dining'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.month_dashboard('2026-07-01') ->> 'spent_cents')::bigint,
  200000::bigint,
  'excludes fun-category spending from spent_cents'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'fun_spent_cents')::bigint,
  25000::bigint,
  'sums fun-category spending separately'
);

select is(
  jsonb_array_length(public.month_dashboard('2026-07-01') -> 'categories'),
  2,
  'excludes fun categories from the category breakdown'
);

select is(
  (select (c ->> 'spent_cents')::bigint
   from jsonb_array_elements(public.month_dashboard('2026-07-01') -> 'fun_categories') c
   where c ->> 'name' = 'Dining'),
  25000::bigint,
  'lists fun-category spending in fun_categories'
);

-- A Transport budget with nothing spent against it yet.
insert into budgets (household_id, category_id, month, amount_cents)
select hm.household_id, c.id, '2026-07-01', 100000
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Transport'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.month_dashboard('2026-07-01') ->> 'remaining_cents')::bigint,
  190000::bigint,
  'anticipates a budgeted-but-unspent category as already committed (290000 - 100000)'
);

-- Transport spending now exceeds its own budget.
insert into expenses (household_id, category_id, amount_cents, occurred_on)
select hm.household_id, c.id, 150000, '2026-07-20'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Transport'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.month_dashboard('2026-07-01') ->> 'remaining_cents')::bigint,
  140000::bigint,
  'uses actual spend once it exceeds the budgeted amount (290000 - 150000)'
);

select * from finish();
rollback;
