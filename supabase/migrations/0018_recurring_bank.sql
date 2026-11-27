-- Which bank account a recurring charge comes out of, so the Recurring page
-- can say "Rent · CIH" and the user knows which balance to keep topped up.
-- Free text rather than a banks table: it is a caption on the rule for now,
-- and nothing groups or totals by it yet.

-- Optional -- every existing rule predates it. Same trimmed 1-60 shape as a
-- label, so whitespace-only is rejected rather than stored invisibly.
alter table recurring_rules add column bank text
  check (bank is null or char_length(trim(bank)) between 1 and 60);

-- The bank is the rule's alone: sync_recurring_rule_expenses copies only
-- category, amount and label onto generated expenses, and regenerates only on
-- a schedule change, so editing just the bank leaves every charge untouched.

-- Identical to the 0017 definition of import_household_data except the
-- recurring-rules insert carries `bank` through. The export is a plain
-- select *, so the column is already in the file; without this a restore
-- would drop it. An older backup has no `bank` key and imports as null.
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
         repeat_unit, repeat_every, start_date, bank)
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
        nullif(rec->>'start_date', '')::date,
        nullif(trim(rec->>'bank'), '')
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
