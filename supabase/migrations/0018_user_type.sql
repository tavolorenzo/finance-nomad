-- ==============================================================================
-- Migración 0018: Soporte de user_type (STANDARD | PREMIUM | ADMIN)
-- ==============================================================================
-- Aplica en PRODUCCIÓN y DESARROLLO.
-- 1. Agrega user_type a user_settings con valor por defecto 'STANDARD'.
-- 2. Protege user_type mediante trigger para impedir auto-escalado vía RLS.
-- 3. Garantiza que todo nuevo usuario creado en auth.users reciba fila en
--    user_settings con user_type = 'STANDARD'.
-- ==============================================================================

-- 1. Agregar columna user_type con restricción de valores válidos
alter table public.user_settings
  add column if not exists user_type text not null default 'STANDARD'
  check (user_type in ('STANDARD', 'PREMIUM', 'ADMIN'));

-- 2. Trigger de seguridad: impedir que clientes autenticados/anónimos modifiquen user_type
create or replace function public.protect_user_type_column()
returns trigger
language plpgsql
as $$
declare
  jwt_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
begin
  if current_user in ('anon', 'authenticated')
     or jwt_role in ('anon', 'authenticated')
  then
    if tg_op = 'INSERT' then
      new.user_type := 'STANDARD';
    elsif tg_op = 'UPDATE' and new.user_type is distinct from old.user_type then
      raise exception 'No tenés permisos para modificar user_type.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_user_type on public.user_settings;
create trigger trg_protect_user_type
  before insert or update on public.user_settings
  for each row
  execute function public.protect_user_type_column();

-- 3. Trigger en auth.users: inicializar user_settings como STANDARD en altas nuevas
create or replace function public.handle_new_user_settings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_settings (user_id, user_type)
  values (new.id, 'STANDARD')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_on_auth_user_created_settings on auth.users;
create trigger trg_on_auth_user_created_settings
  after insert on auth.users
  for each row
  execute function public.handle_new_user_settings();

-- 4. Backfill para usuarios ya existentes sin fila en user_settings
insert into public.user_settings (user_id, user_type)
select id, 'STANDARD'
from auth.users
on conflict (user_id) do nothing;

-- ==============================================================================
-- NOTA POST-MIGRACIÓN (ejecutar manualmente reemplazando tu email):
--
-- update public.user_settings
-- set user_type = 'ADMIN'
-- where user_id = (
--   select id from auth.users where email = 'tu-email@ejemplo.com' limit 1
-- );
-- ==============================================================================
