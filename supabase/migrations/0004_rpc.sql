-- Inserts one expense per active recurring rule covering p_month.
-- Idempotent through expenses_one_per_rule_per_month: calling it repeatedly for
-- the same month inserts nothing the second time.
--
-- security invoker (not definer) is required: expenses_protect_audit_fields
-- (added in 0005_security.sql) unconditionally sets created_by := auth.uid()
-- on insert. Under invoker, this function runs as the calling client, so
-- auth.uid() resolves to that user and the materialized expense is correctly
-- attributed. created_by is intentionally omitted from the insert column list
-- below — the trigger force-sets it and would silently overwrite any value
-- supplied here.
create or replace function public.ensure_recurring_materialized(p_month date)
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  month_start date := date_trunc('month', p_month)::date;
  inserted_count int;
begin
  with candidates as (
    select
      r.household_id,
      r.category_id,
      r.amount_cents,
      r.label,
      r.id as rule_id,
      (month_start + (r.day_of_month - 1) * interval '1 day')::date as occurred_on
    from recurring_rules r
    where r.is_active
      and r.household_id in (select public.my_household_ids())
      and r.start_month <= month_start
      and (r.end_month is null or r.end_month >= month_start)
  )
  insert into expenses (household_id, category_id, amount_cents, occurred_on, note, recurring_rule_id)
  select household_id, category_id, amount_cents, occurred_on, label, rule_id
  from candidates
  on conflict do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

-- The entire dashboard in one round trip.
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
  select household_id into hid from household_members where user_id = auth.uid() limit 1;
  if hid is null then
    return null;
  end if;

  with settings as (
    select currency, locale, save_percent
    from household_settings where household_id = hid
  ),
  salary as (
    select coalesce(
      (select amount_cents from monthly_salaries
       where household_id = hid and month = month_start),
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
    -- The split, mirroring src/domain/savings.ts: fun takes the rounding leftover
    -- so the two buckets always sum to the remainder. Both are zero once spending
    -- passes the salary, but remaining_cents still reports the true overspend.
    'remaining_cents', sal.amount_cents - t.spent_cents,
    'save_cents', case
      when sal.amount_cents - t.spent_cents <= 0 then 0
      else round((sal.amount_cents - t.spent_cents) * s.save_percent / 100.0)
    end,
    'fun_cents', case
      when sal.amount_cents - t.spent_cents <= 0 then 0
      else (sal.amount_cents - t.spent_cents)
           - round((sal.amount_cents - t.spent_cents) * s.save_percent / 100.0)
    end,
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

-- The running savings balance as of p_month: every month's save bucket accrued,
-- plus manual entries. Always computed, never stored, so correcting an old expense
-- flows through to today's balance with no reconciliation step.
--
-- Note: save_percent is the current setting applied to every month. Changing it
-- re-scores history. That is the deliberate simplification — the alternative is
-- snapshotting the percentage per month, which nobody asked for.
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
begin
  select household_id into hid from household_members where user_id = auth.uid() limit 1;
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
            where e.household_id = hid
              and e.occurred_on >= ms.month
              and e.occurred_on < (ms.month + interval '1 month')::date
          ), 0) as remaining_cents
    from monthly_salaries ms
    where ms.household_id = hid
      and ms.month <= month_start
  )
  select
    coalesce(sum(case when remaining_cents > 0
                      then round(remaining_cents * pct / 100.0) else 0 end), 0),
    coalesce(sum(case when month = month_start and remaining_cents > 0
                      then round(remaining_cents * pct / 100.0) else 0 end), 0)
  into accrued, this_month
  from per_month;

  select coalesce(sum(amount_cents), 0) into manual
  from savings_entries
  where household_id = hid and occurred_on < month_end;

  return jsonb_build_object(
    'month', month_start,
    'accrued_cents', accrued,
    'manual_cents', manual,
    'total_cents', accrued + manual,
    'current_month_cents', this_month
  );
end;
$$;
