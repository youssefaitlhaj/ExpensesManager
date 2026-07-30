-- When on, a month with no explicit salary entry inherits the most recent
-- earlier month's amount instead of reporting zero.
alter table household_settings
  add column salary_recurring boolean not null default false;

-- Resolves the effective salary for a month: that month's own explicit entry
-- if one exists; otherwise, when salary_recurring is on, the most recent
-- earlier month's entry; otherwise zero. Editing a specific month's salary
-- (the existing upsert in useSetSalary) always writes that month's own row,
-- so a raise entered for a future month becomes the new baseline every month
-- after it inherits from, while every already-recorded month keeps exactly
-- what was recorded — nothing here ever rewrites monthly_salaries itself.
create or replace function public.effective_salary_for_month(p_month date)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  month_start date := date_trunc('month', p_month)::date;
  hid uuid;
  recurring boolean;
  explicit_cents bigint;
  fallback_cents bigint;
  fallback_month date;
begin
  select household_id into hid from household_members where user_id = auth.uid() limit 1;
  if hid is null then
    return jsonb_build_object('amount_cents', 0, 'is_inherited', false, 'source_month', null);
  end if;

  select salary_recurring into recurring
  from household_settings where household_id = hid;

  select amount_cents into explicit_cents
  from monthly_salaries
  where household_id = hid and month = month_start;

  if explicit_cents is not null then
    return jsonb_build_object('amount_cents', explicit_cents, 'is_inherited', false, 'source_month', null);
  end if;

  if recurring then
    select amount_cents, month into fallback_cents, fallback_month
    from monthly_salaries
    where household_id = hid and month < month_start
    order by month desc
    limit 1;

    if fallback_cents is not null then
      return jsonb_build_object('amount_cents', fallback_cents, 'is_inherited', true, 'source_month', fallback_month);
    end if;
  end if;

  return jsonb_build_object('amount_cents', 0, 'is_inherited', false, 'source_month', null);
end;
$$;

-- month_dashboard now resolves salary through the same fallback rule, so a
-- carried-forward salary is already reflected the first time a new month's
-- dashboard is opened, with no action needed on that month specifically.
-- (This re-derives `hid` a second time via effective_salary_for_month, the
-- same small duplication month_dashboard and savings_balance already each
-- accept for their own household lookups — not worth optimizing away at
-- this data scale.)
--
-- Re-created here on top of the 0006_recurring_tombstones.sql revision: only
-- the `salary` CTE changes (direct monthly_salaries lookup ->
-- effective_salary_for_month). Everything else -- the deterministic
-- `order by household_id` household lookup, and save_cents/fun_cents via
-- public.split_remaining -- is carried forward unchanged from that revision.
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
  -- Assumes one household per user (true today); order by for determinism if
  -- that ever changes.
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
    select category_id, amount_cents, recurring_rule_id
    from expenses
    where household_id = hid
      and occurred_on >= month_start
      and occurred_on < month_end
  ),
  totals as (
    select
      coalesce(sum(amount_cents), 0) as spent_cents,
      coalesce(sum(amount_cents) filter (where recurring_rule_id is not null), 0) as fixed_cents,
      coalesce(sum(amount_cents) filter (where recurring_rule_id is null), 0) as variable_cents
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
    group by c.id, c.name, c.color
    -- Categories with no spend and no budget are noise on the dashboard.
    having coalesce(sum(e.amount_cents), 0) > 0
        or exists (select 1 from budgets b
                   where b.household_id = hid and b.category_id = c.id and b.month = month_start)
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
    'save_percent', s.save_percent,
    -- The split, mirroring src/domain/savings.ts via public.split_remaining:
    -- fun takes the rounding leftover so the two buckets always sum to the
    -- remainder. Both are zero once spending passes the salary, but
    -- remaining_cents still reports the true overspend.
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
    )
  )
  into result
  from settings s, salary sal, totals t;

  return result;
end;
$$;
