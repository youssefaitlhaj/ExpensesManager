-- Security/integrity follow-up to 0001-0003, found in review. Applied as a new
-- migration (append-only history) rather than editing earlier files.

-- =====================================================================
-- Finding 1 (CRITICAL): household_members_self_access only constrained
-- WHO the row is about (user_id = auth.uid()), not WHICH household. Any
-- authenticated user who knew another household's UUID could insert
-- themselves into it as 'owner' and inherit full access to every table
-- that trusts my_household_ids(). Remove the client's INSERT/UPDATE path
-- entirely: a user may only see and leave their own membership rows.
-- Provisioning still works because handle_new_user() is security definer
-- and therefore bypasses RLS (verified below).
-- =====================================================================

drop policy household_members_self_access on household_members;

create policy household_members_select on household_members
  for select to authenticated
  using (user_id = auth.uid());

create policy household_members_delete on household_members
  for delete to authenticated
  using (user_id = auth.uid());

-- Deliberately no INSERT or UPDATE policy: with none granted, RLS denies
-- both by default for the authenticated role. Only the security-definer
-- signup trigger (running as its owner, exempt from RLS) may create rows.

-- =====================================================================
-- Finding 2 (Important): expenses.created_by / savings_entries.created_by
-- (and created_at) were client-settable columns, so a request could
-- forge who an expense is attributed to, or backdate it. Force both to
-- server-derived values on insert, and pin them against tampering on
-- update, regardless of what the client sends in the row payload.
--
-- Client-contract change: callers must NOT send created_by or created_at
-- on insert; any value they send is silently overwritten with auth.uid()
-- / now(). (Flagged for Task 10's useCreateExpense.)
-- =====================================================================

create or replace function public.protect_audit_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  elsif tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create trigger expenses_protect_audit_fields
  before insert or update on expenses
  for each row execute function public.protect_audit_fields();

create trigger savings_entries_protect_audit_fields
  before insert or update on savings_entries
  for each row execute function public.protect_audit_fields();

-- =====================================================================
-- Finding 3 (Important): category_id foreign keys on expenses, budgets,
-- and recurring_rules only guaranteed the category existed somewhere --
-- not that it belonged to the same household_id as the referencing row.
-- Make it structurally impossible with a composite foreign key against
-- a new (id, household_id) uniqueness constraint on categories.
-- =====================================================================

alter table categories
  add constraint categories_id_household_id_key unique (id, household_id);

alter table expenses
  drop constraint expenses_category_id_fkey,
  add constraint expenses_category_household_fkey
    foreign key (category_id, household_id) references categories(id, household_id) on delete restrict;

alter table budgets
  drop constraint budgets_category_id_fkey,
  add constraint budgets_category_household_fkey
    foreign key (category_id, household_id) references categories(id, household_id) on delete cascade;

alter table recurring_rules
  drop constraint recurring_rules_category_id_fkey,
  add constraint recurring_rules_category_household_fkey
    foreign key (category_id, household_id) references categories(id, household_id) on delete restrict;
