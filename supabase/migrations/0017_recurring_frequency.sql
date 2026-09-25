-- A recurring rule could only mean "once a month, on day N". Rent fits; a
-- quarterly insurance premium, a yearly subscription or a cleaner who comes
-- every two weeks did not, and had to be typed in by hand each time.
--
-- A rule now repeats every `repeat_every` days, weeks, months or years,
-- counted from `start_date` -- the date of its first charge, which also
-- decides the phase: "every 3 months from 5 Oct" is Oct, Jan, Apr, Jul.
-- Existing rules become "every 1 month" from start_month + day_of_month,
-- which is exactly what they already did.
--
-- start_month and day_of_month stay, derived from start_date by a trigger:
-- the dashboard, the loans page, the export and any write queued offline by
-- an older client still read or send them.

-- =====================================================================
-- 1. The schedule columns
-- =====================================================================

alter table recurring_rules
  add column repeat_unit text not null default 'month'
    check (repeat_unit in ('day', 'week', 'month', 'year')),
  add column repeat_every int not null default 1
    check (repeat_every between 1 and 366),
  add column start_date date;

update recurring_rules
set start_date = (start_month + (day_of_month - 1) * interval '1 day')::date;

alter table recurring_rules alter column start_date set not null;

-- The 28 cap existed so a monthly rule never needed clamping. It clamps now
-- (a rule on the 31st lands on the 30th in April and the 28th or 29th in
-- February), so any calendar day is a valid first charge.
alter table recurring_rules drop constraint recurring_rules_day_of_month_check;
alter table recurring_rules
  add constraint recurring_rules_day_of_month_check check (day_of_month between 1 and 31);

-- start_date is the source of truth; start_month and day_of_month mirror it.
-- A write that only speaks the old columns -- an import of an old backup, an
-- edit queued offline by a client from before this migration -- still works:
-- when start_date is missing, or left as it was while the old columns moved,
-- it is rebuilt from them instead.
create or replace function public.derive_recurring_schedule()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.start_date is null
     or (tg_op = 'UPDATE'
         and new.start_date is not distinct from old.start_date
         and (new.start_month is distinct from old.start_month
              or new.day_of_month is distinct from old.day_of_month)) then
    new.start_date := public.clamped_day(new.start_month, new.day_of_month);
  end if;

  new.start_month := date_trunc('month', new.start_date)::date;
  new.day_of_month := extract(day from new.start_date)::int;
  return new;
end;
$$;

-- Day `p_day` of the month starting `p_month`, or that month's last day when
-- it is shorter.
create or replace function public.clamped_day(p_month date, p_day int)
returns date
language sql
immutable
set search_path = public
as $$
  select (p_month + (least(p_day,
    extract(day from (p_month + interval '1 month' - interval '1 day'))::int
  ) - 1) * interval '1 day')::date;
$$;

create trigger recurring_rules_derive_schedule
before insert or update on recurring_rules
for each row
execute function public.derive_recurring_schedule();

-- =====================================================================
-- 2. More than one charge a month
-- =====================================================================

-- Idempotency was "one expense per rule per month", which an every-10-days
-- rule breaks by design. It is now one per rule per day; monthly and yearly
-- rules keep their one-a-month guarantee in ensure_recurring_materialized.
drop index expenses_one_per_rule_per_month;
create unique index expenses_one_per_rule_per_day
  on expenses(recurring_rule_id, occurred_on)
  where recurring_rule_id is not null;

-- Tombstones were per (rule, month), which would suppress every charge of an
-- every-10-days rule because one of them was deleted. They are now per
-- (rule, date). `month` stays: a monthly or yearly rule is still dismissed
-- for the whole month, so moving its day later doesn't resurrect a charge
-- the user deleted. Existing tombstones keep their month as their date,
-- which is only ever read through `month` for the monthly rules they belong to.
alter table recurring_dismissals add column occurred_on date;
update recurring_dismissals set occurred_on = month;
alter table recurring_dismissals alter column occurred_on set not null;
alter table recurring_dismissals drop constraint recurring_dismissals_pkey;
alter table recurring_dismissals add primary key (recurring_rule_id, occurred_on);

-- Same as 0006, keyed by date -- and silent while a rule edit is regenerating
-- its own charges (see sync_recurring_rule_expenses), which is a rewrite,
-- not the user dismissing anything.
create or replace function public.dismiss_recurring_on_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.recurring_rule_id is not null
     and coalesce(current_setting('app.regenerating_recurring', true), '') <> 'on' then
    insert into recurring_dismissals (household_id, recurring_rule_id, month, occurred_on)
    values (old.household_id, old.recurring_rule_id,
            date_trunc('month', old.occurred_on)::date, old.occurred_on)
    on conflict (recurring_rule_id, occurred_on) do nothing;
  end if;
  return old;
end;
$$;

-- Moving a generated charge to another day leaves its scheduled date empty,
-- and with one-per-day idempotency the next materialization would fill it
-- again: two charges where the user meant one. The old date is tombstoned,
-- exactly as if that charge had been deleted.
create or replace function public.dismiss_recurring_on_move()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.recurring_rule_id is not null
     and new.occurred_on is distinct from old.occurred_on then
    insert into recurring_dismissals (household_id, recurring_rule_id, month, occurred_on)
    values (old.household_id, old.recurring_rule_id,
            date_trunc('month', old.occurred_on)::date, old.occurred_on)
    on conflict (recurring_rule_id, occurred_on) do nothing;
  end if;
  return new;
end;
$$;

create trigger expenses_dismiss_recurring_on_move
  after update of occurred_on on expenses
  for each row execute function public.dismiss_recurring_on_move();

-- =====================================================================
-- 3. Materialization
-- =====================================================================

-- Every date in the month starting `p_month` on which a schedule charges.
-- Months and years land on the start date's day (clamped), in the months a
-- whole number of periods away from the start; days and weeks step from the
-- start date itself, so they carry across month boundaries unbroken.
create or replace function public.recurring_occurrences(
  p_unit text, p_every int, p_start date, p_month date
)
returns setof date
language plpgsql
immutable
set search_path = public
as $$
declare
  month_start date := date_trunc('month', p_month)::date;
  month_end   date := (month_start + interval '1 month')::date;
  months_away int;
  step        int;
begin
  if p_unit in ('month', 'year') then
    step := p_every * (case p_unit when 'year' then 12 else 1 end);
    months_away := (extract(year from month_start)::int - extract(year from p_start)::int) * 12
                 + (extract(month from month_start)::int - extract(month from p_start)::int);
    if months_away >= 0 and months_away % step = 0 then
      return next public.clamped_day(month_start, extract(day from p_start)::int);
    end if;
    return;
  end if;

  step := p_every * (case p_unit when 'week' then 7 else 1 end);
  return query
    select (p_start + n * step)::date
    from generate_series(
      greatest(0, ceil((month_start - p_start)::numeric / step)::int),
      floor((month_end - 1 - p_start)::numeric / step)::int
    ) as n;
end;
$$;

-- Same contract as the 0015 definition -- idempotent, respects tombstones,
-- returns how many expenses it inserted -- over any number of charges per
-- rule per month.
create or replace function public.ensure_recurring_materialized(p_month date)
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  month_start date := date_trunc('month', p_month)::date;
  month_end   date := (month_start + interval '1 month')::date;
  inserted_count int;
begin
  with candidates as (
    select
      r.household_id,
      r.category_id,
      r.amount_cents,
      r.label,
      r.id as rule_id,
      o.occurred_on
    from recurring_rules r
    cross join lateral public.recurring_occurrences(
      r.repeat_unit, r.repeat_every, r.start_date, month_start
    ) as o(occurred_on)
    where r.is_active
      and r.household_id in (select public.my_household_ids())
      and (r.end_month is null or r.end_month >= month_start)
      and not exists (
        select 1 from recurring_dismissals d
        where d.recurring_rule_id = r.id
          and (d.occurred_on = o.occurred_on
               or (r.repeat_unit in ('month', 'year') and d.month = month_start))
      )
      -- The once-a-month guarantee the old unique index gave monthly rules:
      -- a charge the user moved to another day of the month still counts.
      and not (
        r.repeat_unit in ('month', 'year')
        and exists (
          select 1 from expenses e
          where e.recurring_rule_id = r.id
            and e.occurred_on >= month_start
            and e.occurred_on < month_end
        )
      )
  )
  insert into expenses (household_id, category_id, amount_cents, occurred_on, label, recurring_rule_id)
  select household_id, category_id, amount_cents, occurred_on, label, rule_id
  from candidates
  on conflict do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

-- =====================================================================
-- 4. Editing a rule
-- =====================================================================

-- 0016 rewrote generated charges in place from the current month onward. That
-- still holds for the amount, category and label. A schedule change can't be
-- patched in place -- every 10 days to every 2 weeks changes how many charges
-- there are, not just their dates -- so the charges from this month on are
-- dropped and generated again from the new schedule, for every month that
-- had any. Nothing is tombstoned by that delete; tombstones the user made
-- still apply to the new charges.
create or replace function public.sync_recurring_rule_expenses()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  cut date := date_trunc('month', current_date)::date;
  months date[];
  m date;
begin
  if new.repeat_unit is distinct from old.repeat_unit
     or new.repeat_every is distinct from old.repeat_every
     or new.start_date is distinct from old.start_date then
    perform set_config('app.regenerating_recurring', 'on', true);
    with gone as (
      delete from expenses e
      where e.recurring_rule_id = new.id
        and e.household_id = new.household_id
        and e.occurred_on >= cut
      returning date_trunc('month', e.occurred_on)::date as month
    )
    select array_agg(distinct month) into months from gone;
    perform set_config('app.regenerating_recurring', 'off', true);

    foreach m in array coalesce(months, '{}') loop
      perform public.ensure_recurring_materialized(m);
    end loop;
    return new;
  end if;

  if new.category_id is not distinct from old.category_id
     and new.amount_cents is not distinct from old.amount_cents
     and new.label is not distinct from old.label then
    return new;
  end if;

  update expenses e
  set category_id = new.category_id,
      amount_cents = new.amount_cents,
      label = new.label
  where e.recurring_rule_id = new.id
    and e.household_id = new.household_id
    and e.occurred_on >= cut;

  return new;
end;
$$;

-- =====================================================================
-- 5. Import
-- =====================================================================

-- Identical to the 0015 definition except the recurring-rules loop, which
-- carries the schedule through (and matches on it, so a quarterly and a
-- monthly rule with the same label and amount are two rules, not one).
create or replace function public.import_household_data(payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  hid uuid;
  cat_id_map jsonb := '{}'::jsonb;
  rec jsonb;
  new_cat_id uuid;
  mapped_category uuid;
  categories_added int := 0;
  categories_skipped int := 0;
  rules_added int := 0;
  rules_skipped int := 0;
  budgets_added int := 0;
  budgets_skipped int := 0;
  salaries_added int := 0;
  salaries_skipped int := 0;
  expenses_added int := 0;
  savings_added int := 0;
  settings_updated boolean := false;
begin
  select household_id into hid from household_members where user_id = auth.uid() limit 1;
  if hid is null then
    raise exception 'No household found for the current user.';
  end if;

  -- 1. Categories: match live rows by name, else insert. Build the id map
  -- every later table's category_id looks up. A matched row's color is
  -- updated from the file so a custom color survives a restore too.
  for rec in select * from jsonb_array_elements(coalesce(payload->'categories', '[]'::jsonb))
  loop
    select id into new_cat_id
    from categories
    where household_id = hid
      and archived_at is null
      and lower(name) = lower(rec->>'name');

    if new_cat_id is null then
      insert into categories (household_id, name, color)
      values (hid, rec->>'name', coalesce(rec->>'color', '#3b6ef6'))
      returning id into new_cat_id;
      categories_added := categories_added + 1;
    else
      update categories
      set color = coalesce(rec->>'color', color)
      where id = new_cat_id;
      categories_skipped := categories_skipped + 1;
    end if;

    cat_id_map := cat_id_map || jsonb_build_object(rec->>'id', new_cat_id::text);
  end loop;

  -- 2. Recurring rules: remap category, match on (category, label, amount, day).
  for rec in select * from jsonb_array_elements(coalesce(payload->'recurring_rules', '[]'::jsonb))
  loop
    mapped_category := (cat_id_map ->> (rec->>'category_id'))::uuid;
    if mapped_category is null then
      continue;
    end if;

    if exists (
      select 1 from recurring_rules
      where household_id = hid
        and category_id = mapped_category
        and label = rec->>'label'
        and amount_cents = (rec->>'amount_cents')::bigint
        and day_of_month = (rec->>'day_of_month')::int
        and repeat_unit = coalesce(rec->>'repeat_unit', 'month')
        and repeat_every = coalesce((rec->>'repeat_every')::int, 1)
    ) then
      rules_skipped := rules_skipped + 1;
    else
      -- A backup from before 0017 has no schedule columns: it falls back to
      -- "every 1 month", and derive_recurring_schedule rebuilds start_date
      -- from start_month and day_of_month.
      insert into recurring_rules
        (household_id, category_id, label, amount_cents, day_of_month, start_month, end_month, is_active,
         repeat_unit, repeat_every, start_date)
      values (
        hid,
        mapped_category,
        rec->>'label',
        (rec->>'amount_cents')::bigint,
        (rec->>'day_of_month')::int,
        (rec->>'start_month')::date,
        nullif(rec->>'end_month', '')::date,
        coalesce((rec->>'is_active')::boolean, true),
        coalesce(rec->>'repeat_unit', 'month'),
        coalesce((rec->>'repeat_every')::int, 1),
        nullif(rec->>'start_date', '')::date
      );
      rules_added := rules_added + 1;
    end if;
  end loop;

  -- 3. Budgets: remap category, rely on the table's own (household_id, category_id, month) uniqueness.
  for rec in select * from jsonb_array_elements(coalesce(payload->'budgets', '[]'::jsonb))
  loop
    mapped_category := (cat_id_map ->> (rec->>'category_id'))::uuid;
    if mapped_category is null then
      continue;
    end if;

    insert into budgets (household_id, category_id, month, amount_cents)
    values (hid, mapped_category, (rec->>'month')::date, (rec->>'amount_cents')::bigint)
    on conflict (household_id, category_id, month) do nothing;

    if found then
      budgets_added := budgets_added + 1;
    else
      budgets_skipped := budgets_skipped + 1;
    end if;
  end loop;

  -- 4. Monthly salaries: rely on the table's own (household_id, month) uniqueness.
  for rec in select * from jsonb_array_elements(coalesce(payload->'monthly_salaries', '[]'::jsonb))
  loop
    insert into monthly_salaries (household_id, month, amount_cents)
    values (hid, (rec->>'month')::date, (rec->>'amount_cents')::bigint)
    on conflict (household_id, month) do nothing;

    if found then
      salaries_added := salaries_added + 1;
    else
      salaries_skipped := salaries_skipped + 1;
    end if;
  end loop;

  -- 5. Household settings: only if this household is still at the untouched
  -- defaults — this is closer to "restore a blank slate" than "overwrite my
  -- configured preferences."
  if payload ? 'household_settings' then
    update household_settings
    set currency = coalesce(payload->'household_settings'->>'currency', currency),
        locale = coalesce(payload->'household_settings'->>'locale', locale),
        save_percent = coalesce((payload->'household_settings'->>'save_percent')::int, save_percent),
        salary_recurring = coalesce((payload->'household_settings'->>'salary_recurring')::boolean, salary_recurring),
        updated_at = now()
    where household_id = hid
      and currency = 'USD' and locale = 'en-US' and save_percent = 60 and salary_recurring = false;

    settings_updated := found;
  end if;

  -- 6. Expenses: inserted unconditionally, no natural key to deduplicate against.
  for rec in select * from jsonb_array_elements(coalesce(payload->'expenses', '[]'::jsonb))
  loop
    mapped_category := (cat_id_map ->> (rec->>'category_id'))::uuid;
    if mapped_category is null then
      continue;
    end if;

    insert into expenses (household_id, category_id, amount_cents, occurred_on, label, note)
    values (hid, mapped_category, (rec->>'amount_cents')::bigint, (rec->>'occurred_on')::date,
            rec->>'label', rec->>'note');
    expenses_added := expenses_added + 1;
  end loop;

  -- 7. Savings entries: no category_id, no natural key to deduplicate
  -- against — inserted unconditionally, same as expenses.
  for rec in select * from jsonb_array_elements(coalesce(payload->'savings_entries', '[]'::jsonb))
  loop
    insert into savings_entries (household_id, occurred_on, amount_cents, note)
    values (hid, (rec->>'occurred_on')::date, (rec->>'amount_cents')::bigint, rec->>'note');
    savings_added := savings_added + 1;
  end loop;

  return jsonb_build_object(
    'categories_added', categories_added,
    'categories_skipped', categories_skipped,
    'recurring_rules_added', rules_added,
    'recurring_rules_skipped', rules_skipped,
    'budgets_added', budgets_added,
    'budgets_skipped', budgets_skipped,
    'monthly_salaries_added', salaries_added,
    'monthly_salaries_skipped', salaries_skipped,
    'expenses_added', expenses_added,
    'savings_entries_added', savings_added,
    'settings_updated', settings_updated
  );
end;
$$;
