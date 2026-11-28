-- Two additions from the redesign: a currency per project, and a ledger of
-- money lent to or borrowed from other people.

-- =====================================================================
-- 1. Project currency
-- =====================================================================

-- A project is its own ledger (nothing in it reaches budgets, the dashboard
-- or the forecast), so it can be kept in the currency it's paid in: a trip
-- abroad in yen, a renovation in euros. Amounts are never converted.
-- Null means the household's currency, which is what every existing project
-- has been shown in, so they read exactly as before.
alter table projects add column currency text check (currency ~ '^[A-Z]{3}$');

-- =====================================================================
-- 2. Lent & borrowed
-- =====================================================================

-- Money that moved between this household and a person, and is expected
-- back. Deliberately its own tables: none of the dashboard, budget, savings
-- or forecast functions read them, so a loan to a friend never shows up as
-- spending and a repayment never as income.
create table debts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  -- 'lent': they owe the household. 'borrowed': the household owes them.
  direction text not null check (direction in ('lent', 'borrowed')),
  person text not null check (char_length(trim(person)) between 1 and 60),
  amount_cents bigint not null check (amount_cents > 0),
  -- Each entry keeps its own currency; totals are kept per currency.
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  occurred_on date not null,
  note text check (char_length(note) <= 200),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index debts_household_idx on debts(household_id, occurred_on desc);

-- Lets repayments reference (id, household_id) together, so a repayment can
-- never point at another household's debt -- the same pattern as
-- project_expenses.
alter table debts add constraint debts_id_household_id_key unique (id, household_id);

-- Paid back in parts: one row per repayment. Settled = they sum to the amount.
create table debt_repayments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  debt_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  occurred_on date not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint debt_repayments_debt_household_fkey
    foreign key (debt_id, household_id) references debts(id, household_id) on delete cascade
);

create index debt_repayments_debt_idx on debt_repayments(debt_id, occurred_on);
create index debt_repayments_household_idx on debt_repayments(household_id);

grant select, insert, update, delete on debts, debt_repayments to authenticated;

alter table debts           enable row level security;
alter table debt_repayments enable row level security;

create policy debts_access on debts
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

create policy debt_repayments_access on debt_repayments
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

-- Same client contract as expenses: created_by and created_at are set here.
create trigger debts_protect_audit_fields
  before insert or update on debts
  for each row execute function public.protect_audit_fields();

create trigger debt_repayments_protect_audit_fields
  before insert or update on debt_repayments
  for each row execute function public.protect_audit_fields();

-- Repayments can't add up to more than was lent or borrowed, and a debt's
-- amount can't be lowered below what's already been paid back. The form
-- checks both too; this holds for every writer, including an offline write
-- replayed late. The debt row is locked first, so two repayments recorded at
-- once (two phones) are checked one after the other, not both against the
-- same old total.
create or replace function public.debt_repayments_within_amount()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  owed bigint;
  repaid bigint;
begin
  select amount_cents into owed from debts where id = new.debt_id for update;
  select coalesce(sum(amount_cents), 0) into repaid
  from debt_repayments
  where debt_id = new.debt_id and id is distinct from new.id;
  if repaid + new.amount_cents > owed then
    raise exception 'repayments exceed the amount owed' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger debt_repayments_within_amount
  before insert or update on debt_repayments
  for each row execute function public.debt_repayments_within_amount();

create or replace function public.debt_amount_covers_repayments()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.amount_cents < (select coalesce(sum(amount_cents), 0) from debt_repayments where debt_id = new.id) then
    raise exception 'amount is less than what has been paid back' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger debts_amount_covers_repayments
  before update of amount_cents on debts
  for each row execute function public.debt_amount_covers_repayments();
