-- Migración 0017: Fecha de vencimiento (due_date) y recurrencia en budget_estimates
-- Permite definir fecha de vencimiento real y recurrencia: Semanal, Quincenal, Mensual o Anual.

alter table budget_estimates
  add column if not exists due_date date,
  add column if not exists recurrence text not null default 'MONTHLY'
    check (recurrence in ('WEEKLY', 'BIWEEKLY', 'MONTHLY', 'ANNUAL'));

-- Backfill seguro para registros existentes que solo tenían due_day (1..31):
-- Asigna la fecha correspondiente en el mes en curso acotada al último día del mes.
update budget_estimates
set due_date = make_date(
  extract(year from current_date)::int,
  extract(month from current_date)::int,
  least(
    due_day,
    extract(day from (date_trunc('month', current_date) + interval '1 month - 1 day'))::int
  )
)
where due_date is null
  and due_day is not null
  and due_day between 1 and 31;

create index if not exists idx_budget_estimates_user_due_date
  on budget_estimates(user_id, due_date);
