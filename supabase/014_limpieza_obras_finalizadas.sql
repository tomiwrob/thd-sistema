-- =====================================================================
-- THD Argentina - Actualización 014: limpieza automática de obras finalizadas
--   30 días después de finalizar una obra se borran solos:
--     - toda su documentación (interferencias, planos, fotos, otros)
--     - las fotos de sus partes diarios (remitos de vactor, planillas, ATS),
--       solo de los partes confirmados (o sin estado). La foto del frente de trabajo se conserva.
--   Si la obra se reabre antes, no se borra nada.
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

alter table obras add column if not exists finalizada_at timestamptz;
alter table obras add column if not exists aviso_limpieza_at timestamptz;
alter table obras add column if not exists documentacion_eliminada_at timestamptz;
alter table partes_diarios add column if not exists fotos_eliminadas_at timestamptz;

-- Las obras que ya estaban finalizadas cuentan desde hoy
update obras set finalizada_at = now() where activa = false and finalizada_at is null;

-- Registra cuándo se finaliza o se reabre una obra
create or replace function public.obra_fecha_finalizacion()
returns trigger
language plpgsql
as $$
begin
  if new.activa = false and (tg_op = 'INSERT' or old.activa is distinct from false) then
    new.finalizada_at := now();
    new.aviso_limpieza_at := null;
  elsif new.activa = true and tg_op = 'UPDATE' and old.activa = false then
    new.finalizada_at := null;
    new.aviso_limpieza_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists obra_fecha_finalizacion on obras;
create trigger obra_fecha_finalizacion before insert or update of activa on obras
  for each row execute function public.obra_fecha_finalizacion();
