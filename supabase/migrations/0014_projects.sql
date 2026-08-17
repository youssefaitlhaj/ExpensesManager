-- Projects are one-off spending goals -- a driving licence, a move, a laptop --
-- tracked on their own ledger, deliberately independent of the monthly budget.
--
-- The independence is structural, not a filter: project spending lives in its
-- own table rather than as flagged rows in `expenses`. Had it lived in
-- `expenses`, every money query in the app (month_dashboard's totals, the
-- category breakdown, savings_balance's accrual, the forecast) would need a
-- `project_id is null` clause, and each one would be a place to forget it
-- later. As a separate table, month_dashboard cannot see this data, so it
-- cannot count it -- and this migration changes no existing function.

create table projects (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  -- null means "no target": the project page shows a running total only.
  target_cents bigint check (target_cents > 0),
  started_on date not null default current_date,
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);

create unique index projects_unique_name on projects(household_id, lower(name));

create index projects_household_idx on projects(household_id);

-- Mirrors the composite-key defence added to expenses/budgets/recurring_rules
-- in 0005: it makes it structurally impossible for a project expense to point
-- at a project belonging to a different household.
alter table projects
  add constraint projects_id_household_id_key unique (id, household_id);

create table project_expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  project_id uuid not null,
  label text not null check (char_length(trim(label)) between 1 and 60),
  amount_cents bigint not null check (amount_cents > 0),
  occurred_on date not null,
  note text check (char_length(note) <= 200),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  -- Deleting a project deletes its ledger. `restrict` would force emptying a
  -- project by hand before removing it, which is worst for the case you most
  -- want the delete for: a project you started and abandoned.
  constraint project_expenses_project_household_fkey
    foreign key (project_id, household_id) references projects(id, household_id) on delete cascade
);

create index project_expenses_project_idx on project_expenses(project_id, occurred_on desc);

create index project_expenses_household_idx on project_expenses(household_id);

grant select, insert, update, delete on projects, project_expenses to authenticated;

alter table projects         enable row level security;
alter table project_expenses enable row level security;

create policy projects_access on projects
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

create policy project_expenses_access on project_expenses
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

-- Same client contract as expenses and savings_entries: callers must not send
-- created_by or created_at; the trigger force-sets both on insert and pins
-- them on update. `projects` has no created_by column, so it does not get this
-- trigger -- protect_audit_fields assigns to new.created_by unconditionally.
create trigger project_expenses_protect_audit_fields
  before insert or update on project_expenses
  for each row execute function public.protect_audit_fields();
