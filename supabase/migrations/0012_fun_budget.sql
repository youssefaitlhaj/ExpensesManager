-- A single, optional override for the month's Fun allowance -- shaped like
-- monthly_salaries (one row per household per month) rather than the
-- per-category budgets table, since fun categories deliberately have no
-- individual budgets of their own; this is one number for the whole
-- fun-spending bucket. Absence of a row means "use the auto-computed split
-- (fun_cents)", the same way an absent budgets row means "no cap" elsewhere.
create table fun_budgets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount_cents bigint not null check (amount_cents >= 0),
  updated_at timestamptz not null default now(),
  unique (household_id, month)
);

create index fun_budgets_lookup_idx on fun_budgets(household_id, month);

grant select, insert, update, delete on fun_budgets to authenticated;

alter table fun_budgets enable row level security;

create policy fun_budgets_access on fun_budgets
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

-- Re-created on top of 0011_fun_and_loans.sql: adds one field,
-- fun_budget_cents -- the household's manual override for this month, or
-- null if they haven't set one. The client resolves the effective target as
-- fun_budget_cents ?? fun_cents; no SQL-side fallback logic is needed since
-- fun_cents (the recommendation) is already computed unconditionally.
create or replace function public.month_dashboard(p_month date)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  month_start date := date_trunc('month', p_month)::date;
  month_end   date := (month_start + interval '1 month')::date;
  hid uuid;
  result jsonb;
begin
  select household_id into hid from household_members
  where user_id = auth.uid()
  order by household_id
  limit 1;
  if hid is null then
    return null;
  end if;

  with settings as (
    select currency, locale, save_percent
    from household_settings where household_id = hid
  ),
  salary as (
    select coalesce(
      ((public.effective_salary_for_month(p_month)) ->> 'amount_cents')::bigint,
      0
    ) as amount_cents
  ),
  month_expenses as (
    select e.category_id, e.amount_cents, e.recurring_rule_id, c.is_fun
    from expenses e
    join categories c on c.id = e.category_id
    where e.household_id = hid
      and e.occurred_on >= month_start
      and e.occurred_on < month_end
  ),
  totals as (
    select
      coalesce(sum(amount_cents) filter (where not is_fun), 0) as spent_cents,
      coalesce(sum(amount_cents) filter (where not is_fun and recurring_rule_id is not null), 0) as fixed_cents,
      coalesce(sum(amount_cents) filter (where not is_fun and recurring_rule_id is null), 0) as variable_cents,
      coalesce(sum(amount_cents) filter (where is_fun), 0) as fun_spent_cents
    from month_expenses
  ),
  fun_budget as (
    select amount_cents from fun_budgets
    where household_id = hid and month = month_start
  ),
  per_category as (
    select
      c.id,
      c.name,
      c.color,
      coalesce(sum(e.amount_cents), 0) as spent_cents,
      (select b.amount_cents from budgets b
       where b.household_id = hid and b.category_id = c.id and b.month = month_start) as budget_cents
    from categories c
    left join month_expenses e on e.category_id = c.id
    where c.household_id = hid
      and c.archived_at is null
      and not c.is_fun
    group by c.id, c.name, c.color
    -- Categories with no spend and no budget are noise on the dashboard.
    having coalesce(sum(e.amount_cents), 0) > 0
        or exists (select 1 from budgets b
                   where b.household_id = hid and b.category_id = c.id and b.month = month_start)
    order by spent_cents desc, c.name
  ),
  fun_category as (
    select
      c.id,
      c.name,
      c.color,
      coalesce(sum(e.amount_cents), 0) as spent_cents
    from categories c
    left join month_expenses e on e.category_id = c.id
    where c.household_id = hid
      and c.archived_at is null
      and c.is_fun
    group by c.id, c.name, c.color
    having coalesce(sum(e.amount_cents), 0) > 0
    order by spent_cents desc, c.name
  )
  select jsonb_build_object(
    'month', month_start,
    'currency', s.currency,
    'locale', s.locale,
    'salary_cents', sal.amount_cents,
    'spent_cents', t.spent_cents,
    'fixed_cents', t.fixed_cents,
    'variable_cents', t.variable_cents,
    'fun_spent_cents', t.fun_spent_cents,
    'save_percent', s.save_percent,
    'remaining_cents', sal.amount_cents - t.spent_cents,
    'save_cents', (public.split_remaining(sal.amount_cents - t.spent_cents, s.save_percent) ->> 'save_cents')::bigint,
    'fun_cents', (public.split_remaining(sal.amount_cents - t.spent_cents, s.save_percent) ->> 'fun_cents')::bigint,
    'fun_budget_cents', (select amount_cents from fun_budget),
    'categories', coalesce(
      (select jsonb_agg(jsonb_build_object(
        'category_id', pc.id,
        'name', pc.name,
        'color', pc.color,
        'spent_cents', pc.spent_cents,
        'budget_cents', pc.budget_cents
      )) from per_category pc),
      '[]'::jsonb
    ),
    'fun_categories', coalesce(
      (select jsonb_agg(jsonb_build_object(
        'category_id', fc.id,
        'name', fc.name,
        'color', fc.color,
        'spent_cents', fc.spent_cents,
        'budget_cents', null
      )) from fun_category fc),
      '[]'::jsonb
    )
  )
  into result
  from settings s, salary sal, totals t;

  return result;
end;
$$;
