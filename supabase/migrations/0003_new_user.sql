-- Provisions a household, membership, settings, and starter categories so the
-- app is never empty on first login.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_household_id uuid;
begin
  insert into households (name) values ('My household') returning id into new_household_id;

  insert into household_members (household_id, user_id, role)
  values (new_household_id, new.id, 'owner');

  insert into household_settings (household_id) values (new_household_id);

  insert into categories (household_id, name, color) values
    (new_household_id, 'Groceries', '#12a150'),
    (new_household_id, 'Rent',      '#3b6ef6'),
    (new_household_id, 'Transport', '#7c5cff'),
    (new_household_id, 'Utilities', '#0ea5b7'),
    (new_household_id, 'Dining',    '#d98b0b'),
    (new_household_id, 'Health',    '#d4344a'),
    (new_household_id, 'Shopping',  '#db2777'),
    (new_household_id, 'Other',     '#6b7280');

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
