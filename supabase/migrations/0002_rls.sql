-- Returns the households the caller belongs to. Marked stable so Postgres can
-- cache it within a statement, and security definer so the policy on
-- household_members does not recurse into itself.
create or replace function public.my_household_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select household_id from household_members where user_id = auth.uid();
$$;

-- RLS policies only filter rows the caller can already attempt to touch; the
-- local Postgres image's default ACLs do not include table-level data access
-- for anon/authenticated, so it must be granted explicitly here.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  households,
  household_members,
  household_settings,
  categories,
  monthly_salaries,
  recurring_rules,
  budgets,
  expenses,
  savings_entries
to authenticated;

alter table households            enable row level security;
alter table household_members     enable row level security;
alter table household_settings    enable row level security;
alter table categories            enable row level security;
alter table monthly_salaries      enable row level security;
alter table recurring_rules       enable row level security;
alter table budgets               enable row level security;
alter table expenses              enable row level security;
alter table savings_entries       enable row level security;

create policy households_member_access on households
  for all to authenticated
  using (id in (select public.my_household_ids()))
  with check (id in (select public.my_household_ids()));

create policy household_members_self_access on household_members
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Every remaining table is scoped identically on household_id.
create policy household_settings_access on household_settings
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

create policy categories_access on categories
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

create policy monthly_salaries_access on monthly_salaries
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

create policy recurring_rules_access on recurring_rules
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

create policy budgets_access on budgets
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

create policy expenses_access on expenses
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

create policy savings_entries_access on savings_entries
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));
