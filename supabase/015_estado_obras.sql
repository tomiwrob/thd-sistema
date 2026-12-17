-- =====================================================================
-- THD Argentina - Actualización 015: estado de las obras (A REALIZAR / ACTIVA / FINALIZADA)
--   - A realizar: obra pendiente, con fecha aproximada de inicio. No aparece para cargar partes.
--   - Activa: se toca "Iniciar" cuando arranca (la fecha de inicio pasa a ser ese día).
--   - Finalizada: igual que antes (a los 30 días se borran su documentación y las fotos de sus partes).
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

alter table obras add column if not exists estado text;
update obras set estado = case when activa = false then 'finalizada' else 'activa' end where estado is null;
alter table obras alter column estado set default 'activa';
alter table obras alter column estado set not null;
alter table obras drop constraint if exists obras_estado_check;
alter table obras add constraint obras_estado_check check (estado in ('a_realizar','activa','finalizada'));

-- Mantiene "activa" (= no finalizada) y las fechas de inicio/finalización al cambiar el estado
create or replace function public.obra_fecha_finalizacion()
returns trigger
language plpgsql
as $$
declare
  v_antes text := case when tg_op = 'UPDATE' then old.estado else null end;
begin
  if tg_op = 'INSERT' then
    new.estado := case when new.activa = false and coalesce(new.estado, 'activa') = 'activa' then 'finalizada'
                       else coalesce(new.estado, 'activa') end;
  elsif new.estado is not distinct from old.estado and new.activa is distinct from old.activa then
    -- cambio hecho solo sobre "activa"
    new.estado := case when new.activa = false then 'finalizada'
                       when old.estado = 'finalizada' then 'activa'
                       else old.estado end;
  end if;
  new.activa := new.estado <> 'finalizada';

  if new.estado = 'finalizada' and v_antes is distinct from 'finalizada' then
    new.finalizada_at := now();
    new.aviso_limpieza_at := null;
  elsif new.estado <> 'finalizada' and v_antes = 'finalizada' then
    new.finalizada_at := null;
    new.aviso_limpieza_at := null;
  end if;

  if new.estado = 'activa' and v_antes = 'a_realizar' then
    new.fecha := current_date; -- fecha real de inicio
  end if;
  return new;
end;
$$;
drop trigger if exists obra_fecha_finalizacion on obras;
create trigger obra_fecha_finalizacion before insert or update on obras
  for each row execute function public.obra_fecha_finalizacion();
