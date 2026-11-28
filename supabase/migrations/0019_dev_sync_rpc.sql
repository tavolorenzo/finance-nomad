-- ==============================================================================
-- Migración 0019: RPC de Purga de Ledger para Sync Prod -> Dev
-- ==============================================================================
-- IMPORTANTE: Ejecutar ÚNICAMENTE en la base de datos de DESARROLLO (dev).
-- NO ejecutar en producción.
--
-- Esta función permite que el endpoint server-side /api/admin/sync-from-prod
-- (ejecutado con service_role) limpie los registros del usuario destino en dev
-- respetando el trigger prevent_hard_delete_ledger_entities (migración 0015).
-- ==============================================================================

create or replace function public.admin_purge_user_ledger_data(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user_id is null then
    raise exception 'p_user_id es obligatorio.';
  end if;

  -- Habilita el borrado físico únicamente dentro de esta transacción
  perform set_config('app.allow_hard_delete', 'on', true);

  delete from public.portfolio_transactions where user_id = p_user_id;
  delete from public.loan_installments
    where loan_id in (select id from public.loans where user_id = p_user_id);
  delete from public.loans where user_id = p_user_id;
  delete from public.budget_estimates where user_id = p_user_id;
  delete from public.master_transactions where user_id = p_user_id;
  delete from public.accounts where user_id = p_user_id;
  delete from public.institutions where user_id = p_user_id;
  delete from public.categories where user_id = p_user_id;
  delete from public.people where user_id = p_user_id;
end;
$$;

-- Restringir ejecución exclusivamente a service_role
revoke all on function public.admin_purge_user_ledger_data(uuid) from public;
revoke all on function public.admin_purge_user_ledger_data(uuid) from anon;
revoke all on function public.admin_purge_user_ledger_data(uuid) from authenticated;
grant execute on function public.admin_purge_user_ledger_data(uuid) to service_role;
