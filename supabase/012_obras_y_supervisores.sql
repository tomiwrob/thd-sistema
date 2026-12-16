-- =====================================================================
-- THD Argentina - Actualización 012: obras, supervisores y confirmación de partes
--   - Nuevo rol "supervisor": carga partes y confirma/observa los de sus obras; el resto, solo lectura.
--   - Obras: número de obra, ubicación, cliente, centro de costo, supervisor asignado y estado (activa / finalizada).
--   - Partes diarios: se cargan para una obra y quedan "pendiente" hasta que el supervisor los confirma
--     o los marca "observado" con un comentario. El jefe que lo cargó corrige y vuelve a "pendiente".
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

-- ---------- Rol supervisor ----------
alter table perfiles drop constraint if exists perfiles_rol_check;
alter table perfiles add constraint perfiles_rol_check check (rol in ('editor','jefe_obra','supervisor','pendiente'));

create or replace function public.tiene_acceso()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from perfiles where id = auth.uid() and rol in ('editor','jefe_obra','supervisor'));
$$;

create or replace function public.puede_cargar_partes()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from perfiles where id = auth.uid() and rol in ('editor','jefe_obra','supervisor'));
$$;

-- ---------- Obras ----------
alter table obras alter column nombre drop not null;
alter table obras add column if not exists numero text;
alter table obras add column if not exists supervisor_id uuid references perfiles(id) on delete set null;
alter table obras add column if not exists activa boolean not null default true;
create unique index if not exists obras_numero_unico on obras (lower(numero)) where numero is not null;

-- ---------- Estado de los partes ----------
alter table partes_diarios add column if not exists creado_por uuid default auth.uid();
alter table partes_diarios add column if not exists estado text;
alter table partes_diarios alter column estado set default 'pendiente';
alter table partes_diarios drop constraint if exists partes_diarios_estado_check;
alter table partes_diarios add constraint partes_diarios_estado_check
  check (estado is null or estado in ('pendiente','confirmado','observado'));
alter table partes_diarios add column if not exists revisado_por uuid references perfiles(id) on delete set null;
alter table partes_diarios add column if not exists revisado_nombre text;
alter table partes_diarios add column if not exists revisado_at timestamptz;
alter table partes_diarios add column if not exists comentario_revision text;
alter table partes_diarios add column if not exists respuesta_correccion text;
-- (los partes anteriores quedan sin estado: no necesitan confirmación)

-- Todo parte nuevo con obra entra "pendiente" (no se puede cargar ya confirmado)
create or replace function public.parte_nuevo_pendiente()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  new.estado := case when new.obra_id is null then null else 'pendiente' end;
  new.revisado_por := null;
  new.revisado_nombre := null;
  new.revisado_at := null;
  new.comentario_revision := null;
  new.respuesta_correccion := null;
  new.creado_por := auth.uid();
  return new;
end;
$$;
drop trigger if exists parte_nuevo_pendiente on partes_diarios;
create trigger parte_nuevo_pendiente before insert on partes_diarios
  for each row execute function public.parte_nuevo_pendiente();

-- ---------- Confirmar u observar (supervisor de la obra o editor) ----------
create or replace function public.revisar_parte(p_id bigint, p_estado text, p_comentario text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_sup uuid;
  v_nombre text;
begin
  if p_estado not in ('confirmado','observado') then
    raise exception 'Estado no válido';
  end if;
  if p_estado = 'observado' and coalesce(trim(p_comentario), '') = '' then
    raise exception 'Escribí qué hay que corregir';
  end if;
  select o.supervisor_id into v_sup
  from partes_diarios p join obras o on o.id = p.obra_id
  where p.id = p_id;
  if not (es_editor() or (v_sup is not null and v_sup = auth.uid())) then
    raise exception 'Solo el supervisor de la obra puede confirmar este parte';
  end if;
  select coalesce(nullif(nombre, ''), email) into v_nombre from perfiles where id = auth.uid();
  update partes_diarios
     set estado = p_estado,
         revisado_por = auth.uid(),
         revisado_nombre = v_nombre,
         revisado_at = now(),
         comentario_revision = case when p_estado = 'observado' then trim(p_comentario) else comentario_revision end
   where id = p_id;
end;
$$;

-- ---------- Corregir un parte observado (quien lo cargó o un editor) ----------
create or replace function public.corregir_parte(p_id bigint, p_tareas text, p_observaciones text, p_respuesta text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_autor uuid;
  v_estado text;
begin
  select creado_por, estado into v_autor, v_estado from partes_diarios where id = p_id;
  if v_estado is distinct from 'observado' then
    raise exception 'Solo se pueden corregir partes observados';
  end if;
  if not (es_editor() or (v_autor is not null and v_autor = auth.uid())) then
    raise exception 'Solo quien cargó el parte puede corregirlo';
  end if;
  update partes_diarios
     set tareas = nullif(trim(p_tareas), ''),
         observaciones = nullif(trim(p_observaciones), ''),
         respuesta_correccion = nullif(trim(p_respuesta), ''),
         estado = 'pendiente'
   where id = p_id;
end;
$$;

revoke all on function public.revisar_parte(bigint, text, text) from public, anon;
revoke all on function public.corregir_parte(bigint, text, text, text) from public, anon;
grant execute on function public.revisar_parte(bigint, text, text) to authenticated;
grant execute on function public.corregir_parte(bigint, text, text, text) to authenticated;

-- Resultado: usuarios y su rol
select email, nombre, rol from perfiles order by rol, email;
