-- Review follow-up to 0004_rpc.sql, found in a live-behavior audit. Applied as
-- a new migration (append-only history) rather than editing 0004/0005.

-- =====================================================================
-- Finding 1 (Important, human-ruled): a deleted materialized expense
-- reappeared the next time ensure_recurring_materialized ran for that month,
-- because the function only ever looked at recurring_rules and the
-- idempotency index, never at whether the expense had since been removed.
-- The spec treats materialized rows as ordinary editable/deletable expenses,
-- so a user who deletes a rent charge paid another way must see it stay
-- gone. Fix: a tombstone table plus a trigger that writes one whenever a
-- materialized expense is deleted, and a materialization query that skips
-- any (rule, month) with a tombstone.
-- =====================================================================

create table recurring_dismissals (
  household_id uuid not null references households(id) on delete cascade,
  recurring_rule_id uuid not null references recurring_rules(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  created_at timestamptz not null default now(),
  primary key (recurring_rule_id, month)
);

create index recurring_dismissals_household_idx on recurring_dismissals(household_id);

grant select, insert, update, delete on recurring_dismissals to authenticated;

alter table recurring_dismissals enable row level security;

create policy recurring_dismissals_household_access on recurring_dismissals
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

-- Writes a tombstone whenever a materialized expense (recurring_rule_id is
-- not null) is deleted. Hooking the table itself, rather than a specific
-- RPC, means every delete path -- the client's plain `delete`, an admin
-- action, anything -- is covered with no special-casing; Task 10's
-- useDeleteExpense needs no awareness of this at all. Deleting an ordinary
-- (non-recurring) expense takes the `if` branch to false and writes nothing.
--
-- security definer (matching protect_audit_fields' precedent in
-- 0005_security.sql): this is a system-derived side effect of a delete the
-- user already had permission to perform, not new user input, so it does
-- not need to re-run under the caller's privileges -- and using definer
-- means it can never be blocked by a gap between the expenses delete policy
-- and the recurring_dismissals write policy.
--
-- Restoring a dismissed rule for a month is possible without a further
-- migration: delete the corresponding recurring_dismissals row and call
-- ensure_recurring_materialized again for that month. No un-dismiss UI is
-- built here -- the data model just doesn't preclude adding one later.
create or replace function public.dismiss_recurring_on_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.recurring_rule_id is not null then
    insert into recurring_dismissals (household_id, recurring_rule_id, month)
    values (old.household_id, old.recurring_rule_id, date_trunc('month', old.occurred_on)::date)
    on conflict (recurring_rule_id, month) do nothing;
  end if;
  return old;
end;
$$;

create trigger expenses_dismiss_recurring_on_delete
  after delete on expenses
  for each row execute function public.dismiss_recurring_on_delete();

-- =====================================================================
-- Finding 3 (Important): the parity test compared two JavaScript
-- implementations of the split formula and never touched Postgres, so a
-- divergence in the SQL formula would have gone undetected. Extracting the
-- inline `case` expressions (repeated in month_dashboard and
-- savings_balance) into one function gives both callers a single source of
-- truth and gives the parity test a real SQL target to call directly.
-- =====================================================================

-- p_remaining_cents is `numeric` rather than `bigint`: both call sites derive
-- it from `sum(bigint)`, which Postgres widens to `numeric` (to avoid silent
-- overflow), so a `bigint` parameter would reject every real caller.
create or replace function public.split_remaining(p_remaining_cents numeric, p_save_percent int)
returns jsonb
language sql
immutable
as $$
  select case
    when p_remaining_cents <= 0 then
      jsonb_build_object('save_cents', 0::bigint, 'fun_cents', 0::bigint)
    else
      jsonb_build_object(
        'save_cents', round(p_remaining_cents * p_save_percent / 100.0)::bigint,
        'fun_cents', (p_remaining_cents - round(p_remaining_cents * p_save_percent / 100.0))::bigint
      )
  end;
$$;

-- Re-created below with:
--   - the tombstone filter (Finding 1)
--   - a corrected SECURITY INVOKER comment (Finding 2, see below)
--
-- Finding 2 (Important): the previous revision's comment here (in
-- 0004_rpc.sql) claimed that SECURITY INVOKER was required because
-- auth.uid() "resolves differently" under DEFINER vs INVOKER. That claim is
-- false -- auth.uid() reads current_setting('request.jwt.claims'), a
-- session/transaction-scoped GUC set by PostgREST for the request, which
-- SECURITY DEFINER does not change or hide. The function still runs
-- SECURITY INVOKER, but for the correct reason: running as the caller means
-- table-level RLS applies to every statement this function executes, as
-- defense-in-depth on top of the explicit household_id filters already in
-- the query -- exactly as if the client had issued the query directly.
-- SECURITY DEFINER would run those statements as this function's owner,
-- bypassing RLS, which is not wanted here since there is no privileged
-- operation (like handle_new_user's household bootstrap) that requires it.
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
      and not exists (
        select 1 from recurring_dismissals d
        where d.recurring_rule_id = r.id and d.month = month_start
      )
  )
  insert into expenses (household_id, category_id, amount_cents, occurred_on, note, recurring_rule_id)
  select household_id, category_id, amount_cents, occurred_on, label, rule_id
  from candidates
  on conflict do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

-- month_dashboard and savings_balance both call split_remaining instead of
-- repeating the case expression inline, and both pick a household with
-- `order by household_id` for determinism (assumes one household per user,
-- true today; an arbitrary pick under a future multi-household model would
-- silently show the wrong month, so ordering at least makes today's single
-- match deterministic and any future multi-match visible/reproducible).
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
  -- Assumes one household per user (true today); order by for determinism if
  -- that ever changes.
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
            where e.household_id = hid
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
                      else 0 end), 0)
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
