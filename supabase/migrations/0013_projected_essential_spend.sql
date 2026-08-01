-- The Remaining / Monthly Saving / Monthly Fun figures previously used
-- actual spend-to-date, which understates committed spending early in the
-- month: a $300 Groceries budget with only $60 posted so far left $240 of
-- essentially-already-decided spending out of the calculation, making the
-- recommendation look more generous than it really is. For each essential
-- (non-fun) category, the greater of its budget or its actual spend this
-- month is now treated as "spent" for this purpose -- the budget while it
-- hasn't been exceeded yet, the real number once it has. spent_cents itself
-- (the literal, factual figure shown as "Spent") is unchanged; only the
-- basis for remaining_cents/save_cents/fun_cents shifts.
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
  -- Every essential category's actual spend and budget, unfiltered -- the
  -- source both per_category (the display list, filtered below) and the
  -- projection (unfiltered: a budgeted-but-unspent category must still
  -- count) are derived from.
  essential_category_totals as (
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
  ),
  projected as (
    select coalesce(sum(greatest(coalesce(budget_cents, 0), spent_cents)), 0) as projected_spent_cents
    from essential_category_totals
  ),
  per_category as (
    select id, name, color, spent_cents, budget_cents
    from essential_category_totals
    -- Categories with no spend and no budget are noise on the dashboard.
    where spent_cents > 0 or budget_cents is not null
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
    'remaining_cents', sal.amount_cents - p.projected_spent_cents,
    'save_cents', (public.split_remaining(sal.amount_cents - p.projected_spent_cents, s.save_percent) ->> 'save_cents')::bigint,
    'fun_cents', (public.split_remaining(sal.amount_cents - p.projected_spent_cents, s.save_percent) ->> 'fun_cents')::bigint,
    'fun_budget_cents', (select amount_cents from fun_budget),
    'categories', coalesce(
      (select jsonb_agg(jsonb_build_object(
        'category_id', pc.id,
        'name', pc.name,
        'color', pc.color,
        'spent_cents', pc.spent_cents,
        'budget_cents', pc.budget_cents
      ) order by pc.spent_cents desc, pc.name) from per_category pc),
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
  from settings s, salary sal, totals t, projected p;

  return result;
end;
$$;
