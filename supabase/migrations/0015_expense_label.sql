-- An expense had exactly one piece of free text, `note`, and it was being asked
-- to be two things at once: the short caption that tells two Groceries rows
-- apart ("Coffee"), and the place to write down what the purchase actually was.
-- The first is what the expenses donut slices by, so it has to be short and
-- repeated verbatim across rows; the second wants to be long and is written
-- once. Splitting them gives `label` for the caption and leaves `note` as the
-- description.

-- Optional, unlike project_expenses.label -- expenses predate it, so every
-- existing row would violate a not-null. Same 60-char shape otherwise, and
-- whitespace-only is rejected rather than stored as an invisible label.
alter table expenses add column label text
  check (label is null or char_length(trim(label)) between 1 and 60);

-- Existing notes were, in practice, labels: short strings typed to identify a
-- row. Move the ones that fit into the field they were standing in for, rather
-- than starting every existing expense unlabelled. Longer notes stay notes --
-- truncating them into a label would lose text the user wrote.
update expenses
set label = trim(note), note = null
where note is not null and char_length(trim(note)) between 1 and 60;

-- A note is now a description rather than a caption, so the cap that suited a
-- one-line note is the wrong ceiling.
alter table expenses drop constraint if exists expenses_note_check;
alter table expenses add constraint expenses_note_check check (char_length(note) <= 1000);

-- Byte-identical to the 0010 definition of import_household_data except the
-- expenses loop now carries `label` through. Without this a restore would
-- silently drop every label in the backup file (the export is a plain
-- select *, so the column is already in the file).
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

-- A recurring rule's label was already the caption of every expense it
-- materialized -- it just had nowhere to land but `note`. Now that expenses
-- have a label of their own, it lands there, so "Rent" charts as one slice
-- whether the row was typed by hand or generated by the rule. Otherwise
-- identical to the 0006 definition.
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
  insert into expenses (household_id, category_id, amount_cents, occurred_on, label, recurring_rule_id)
  select household_id, category_id, amount_cents, occurred_on, label, rule_id
  from candidates
  on conflict do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;
