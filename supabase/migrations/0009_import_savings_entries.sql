-- Fixes a gap found reviewing Task 7 and Task 8 together: the client export
-- (useHouseholdExport.ts) includes savings_entries, but import_household_data
-- never processed that table, silently dropping manually-entered savings
-- entries (bonuses, withdrawals) on restore. This is byte-identical to the
-- 0008 definition of import_household_data except for the new savings_entries
-- block (step 7) and the new savings_added key in the returned summary — every
-- other table's processing is unchanged.
--
-- Categories are matched by name (case-insensitive, live rows only) and
-- resolved to an id map; every later table's category_id reference goes
-- through that map, never the file's original UUIDs, since those belong to
-- a different household's rows. Recurring rules, budgets, and monthly
-- salaries are inserted only if nothing already matches; expenses have no
-- natural key to deduplicate against, so they are always inserted, and
-- importing the same backup twice will duplicate them — documented in the
-- Settings UI, not a defect. Imported expenses do not attempt to relink to a
-- recurring rule (recurring_rule_id stays null) — reconstructing that link
-- would need a second id map for rules whose own id may have changed on
-- import, for no real benefit to a backup-restore use case. Savings entries
-- have no category_id and, like expenses, no natural key to deduplicate
-- against, so they are always inserted unconditionally too.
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
  -- every later table's category_id looks up.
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
    ) then
      rules_skipped := rules_skipped + 1;
    else
      insert into recurring_rules
        (household_id, category_id, label, amount_cents, day_of_month, start_month, end_month, is_active)
      values (
        hid,
        mapped_category,
        rec->>'label',
        (rec->>'amount_cents')::bigint,
        (rec->>'day_of_month')::int,
        (rec->>'start_month')::date,
        nullif(rec->>'end_month', '')::date,
        coalesce((rec->>'is_active')::boolean, true)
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

    insert into expenses (household_id, category_id, amount_cents, occurred_on, note)
    values (hid, mapped_category, (rec->>'amount_cents')::bigint, (rec->>'occurred_on')::date, rec->>'note');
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
