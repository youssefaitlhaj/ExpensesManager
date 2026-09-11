-- Editing a recurring rule changed only what the rule would generate *next*.
-- Rent already materialized for this month and the months ahead kept the old
-- amount, so raising rent from 800 to 850 left the dashboard, the budgets and
-- the forecast all quoting a figure the user had just corrected -- and the
-- only fix was deleting each generated expense by hand, which writes a
-- dismissal tombstone and suppresses the rule for that month entirely.
--
-- A trigger rather than an RPC the client calls: the propagation is a property
-- of what a recurring rule *means*, so it must hold no matter which code path
-- does the update -- the rules page today, an import or a fix-up query later.
--
-- Past months are left exactly as they were. They record what was actually
-- spent; a rent rise in September is not evidence that August's rent was
-- wrong. The cut is the start of the current month, the same "from here
-- onward" rule the salary carry-forward uses.
create or replace function public.sync_recurring_rule_expenses()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  -- Only the fields a materialized expense copies. Toggling is_active or
  -- moving end_month must not rewrite anything: those change which months the
  -- rule generates, and answering them by deleting expenses would fire
  -- dismiss_recurring_on_delete and tombstone those months for good.
  if new.category_id is not distinct from old.category_id
     and new.amount_cents is not distinct from old.amount_cents
     and new.label is not distinct from old.label
     and new.day_of_month is not distinct from old.day_of_month then
    return new;
  end if;

  update expenses e
  set category_id = new.category_id,
      amount_cents = new.amount_cents,
      label = new.label,
      -- day_of_month is capped at 28, so this can never spill into the next
      -- month and collide with expenses_one_per_rule_per_month.
      occurred_on = (date_trunc('month', e.occurred_on)
                     + (new.day_of_month - 1) * interval '1 day')::date
  where e.recurring_rule_id = new.id
    and e.household_id = new.household_id
    and e.occurred_on >= date_trunc('month', current_date)::date;

  return new;
end;
$$;

create trigger recurring_rules_sync_expenses
after update on recurring_rules
for each row
execute function public.sync_recurring_rule_expenses();
