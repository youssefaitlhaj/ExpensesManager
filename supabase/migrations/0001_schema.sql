-- Households own all data. A single user gets one household at signup; adding
-- members later requires no schema change.
create table households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'My household',
  created_at timestamptz not null default now()
);

create table household_members (
  household_id uuid not null references households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create index household_members_user_idx on household_members(user_id);

create table household_settings (
  household_id uuid primary key references households(id) on delete cascade,
  currency text not null default 'USD' check (char_length(currency) = 3),
  locale text not null default 'en-US',
  -- What share of each month's remainder goes to saving; fun gets the rest.
  save_percent int not null default 60 check (save_percent between 0 and 100),
  updated_at timestamptz not null default now()
);

create table categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 40),
  color text not null default '#3b6ef6' check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon text,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

-- Names are unique among live categories only, so an archived "Rent" does not
-- block creating a new one.
create unique index categories_unique_live_name
  on categories(household_id, lower(name))
  where archived_at is null;

create index categories_household_idx on categories(household_id);

create table monthly_salaries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount_cents bigint not null check (amount_cents >= 0),
  updated_at timestamptz not null default now(),
  unique (household_id, month)
);

create table recurring_rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  category_id uuid not null references categories(id) on delete restrict,
  label text not null check (char_length(trim(label)) between 1 and 60),
  amount_cents bigint not null check (amount_cents > 0),
  -- Capped at 28 so every rule lands in every month with no clamping logic.
  day_of_month int not null check (day_of_month between 1 and 28),
  start_month date not null check (extract(day from start_month) = 1),
  end_month date check (extract(day from end_month) = 1),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_month is null or end_month >= start_month)
);

create index recurring_rules_household_idx on recurring_rules(household_id);

create table budgets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  category_id uuid not null references categories(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount_cents bigint not null check (amount_cents >= 0),
  updated_at timestamptz not null default now(),
  unique (household_id, category_id, month)
);

create index budgets_lookup_idx on budgets(household_id, month);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  category_id uuid not null references categories(id) on delete restrict,
  amount_cents bigint not null check (amount_cents > 0),
  occurred_on date not null,
  note text check (char_length(note) <= 200),
  recurring_rule_id uuid references recurring_rules(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index expenses_month_idx on expenses(household_id, occurred_on);

-- This is what makes recurring materialization idempotent: one expense per rule
-- per month, so reloading a month can never duplicate rent.
create unique index expenses_one_per_rule_per_month
  on expenses(recurring_rule_id, (date_trunc('month', occurred_on::timestamp)))
  where recurring_rule_id is not null;

-- Money saved from sources other than the monthly split: a bonus, a gift, a
-- transfer in. Negative amounts record a withdrawal. Zero is meaningless.
create table savings_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  occurred_on date not null,
  amount_cents bigint not null check (amount_cents <> 0),
  note text check (char_length(note) <= 200),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index savings_entries_lookup_idx on savings_entries(household_id, occurred_on);
