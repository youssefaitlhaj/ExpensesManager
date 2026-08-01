-- Fun spending is tracked separately from the core budget/spend numbers: any
-- category flagged is_fun has its expenses excluded from spent_cents,
-- fixed_cents, variable_cents, the main category breakdown, and savings
-- accrual, and counted instead against the existing Monthly Fun allowance
-- (fun_cents, already computed via split_remaining). A loan is nothing more
-- than a recurring expense with an organizational flag -- it already reduces
-- spent_cents/accrual through the existing recurring-expense machinery once
-- materialized, so is_loan needs no function changes, only the column.

alter table categories
  add column is_fun boolean not null default false;

alter table recurring_rules
  add column is_loan boolean not null default false;

-- Re-created on top of 0007_salary_recurring.sql: adds the is_fun exclusion
-- (via a join to categories in month_expenses, and a `not is_fun` filter on
-- both the totals and the per-category CTE) and two new fields --
-- fun_spent_cents and fun_categories, the fun-side mirror of spent_cents and
-- categories. Everything else -- effective_salary_for_month, the
-- deterministic household lookup, split_remaining -- is unchanged from that
-- revision.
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

-- Re-created on top of 0006_recurring_tombstones.sql: excludes is_fun-flagged
-- categories' expenses from the remaining_cents used for accrual (via a join
-- to categories in the correlated subquery), and adds avg_monthly_save_cents
-- -- accrued_cents divided by the number of months contributing to it, floor
-- rounded, with a minimum divisor of 1 so a brand-new household never divides
-- by zero. This is the "actual historical pace" the savings projection chart
-- runs forward, distinct from fun_cents (this month's live recommendation).
create or replace function public.savings_balance(p_month date)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  month_start date := date_trunc('month', p_month)::date;
  month_end   date := (month_start + interval '1 month')::date;
  hid uuid;
  pct int;
  accrued bigint;
  manual bigint;
  this_month bigint;
  month_count int;
begin
  select household_id into hid from household_members
  where user_id = auth.uid()
  order by household_id
  limit 1;
  if hid is null then
    return null;
  end if;

  select save_percent into pct from household_settings where household_id = hid;

  with per_month as (
    select
      ms.month,
      ms.amount_cents
        - coalesce((
            select sum(e.amount_cents) from expenses e
            join categories c on c.id = e.category_id
            where e.household_id = hid
              and not c.is_fun
              and e.occurred_on >= ms.month
              and e.occurred_on < (ms.month + interval '1 month')::date
          ), 0) as remaining_cents
    from monthly_salaries ms
    where ms.household_id = hid
      and ms.month <= month_start
  )
  select
    coalesce(sum((public.split_remaining(remaining_cents, pct) ->> 'save_cents')::bigint), 0),
    coalesce(sum(case when month = month_start
                      then (public.split_remaining(remaining_cents, pct) ->> 'save_cents')::bigint
                      else 0 end), 0),
    count(*)
  into accrued, this_month, month_count
  from per_month;

  select coalesce(sum(amount_cents), 0) into manual
  from savings_entries
  where household_id = hid and occurred_on < month_end;

  return jsonb_build_object(
    'month', month_start,
    'accrued_cents', accrued,
    'manual_cents', manual,
    'total_cents', accrued + manual,
    'current_month_cents', this_month,
    'avg_monthly_save_cents', accrued / greatest(month_count, 1)
  );
end;
$$;
