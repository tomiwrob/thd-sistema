-- =====================================================================
-- THD Argentina - Actualización 028: editar partes diarios
--   - Pueden editar todos los datos de un parte: los administradores y supervisores (cualquier parte)
--     y los jefes de equipo (los partes que ven: los suyos y los de su centro de costo).
--   - Queda registrado quién lo editó y cuándo.
--   - Si un jefe edita un parte ya confirmado u observado, vuelve a "Por confirmar".
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

alter table partes_diarios add column if not exists editado_por uuid;
alter table partes_diarios add column if not exists editado_nombre text;
alter table partes_diarios add column if not exists editado_at timestamptz;

create or replace function public.puede_editar_parte(p_parte bigint)
returns boolean
language sql stable security definer set search_path = public
as $$
  select puede_cargar_partes() and puede_ver_parte_id(p_parte);
$$;

-- ---------- Parte ----------
drop policy if exists "editan quienes pueden" on partes_diarios;
create policy "editan quienes pueden" on partes_diarios for update to authenticated
  using (puede_editar_parte(id))
  with check (ve_todos_los_partes() or puede_cargar_parte_en(centro_costo_id));

-- ---------- Personal y fotos del parte ----------
drop policy if exists "editan personal" on parte_personal;
create policy "editan personal" on parte_personal for delete to authenticated using (puede_editar_parte(parte_id));
drop policy if exists "editan fotos" on parte_fotos;
create policy "editan fotos" on parte_fotos for delete to authenticated using (puede_editar_parte(parte_id));

-- Archivos de las fotos (partes/<id>/...)
drop policy if exists "editan fotos de partes" on storage.objects;
create policy "editan fotos de partes" on storage.objects for delete to authenticated
  using (
    bucket_id = 'fotos' and name like 'partes/%' and split_part(name, '/', 2) ~ '^\d+$'
    and puede_editar_parte(split_part(name, '/', 2)::bigint)
  );

-- ---------- Al editar: registro y estado ----------
create or replace function public.parte_editado()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  cambio_datos boolean;
begin
  -- Solo cuenta como edición si cambian los datos del parte (no la revisión del supervisor)
  cambio_datos := (new.fecha, new.obra_id, new.obrador, new.ubicacion, new.cliente, new.centro_costo_id, new.equipo_id,
                   new.vactor_contratado, new.tareas, new.observaciones)
                  is distinct from
                  (old.fecha, old.obra_id, old.obrador, old.ubicacion, old.cliente, old.centro_costo_id, old.equipo_id,
                   old.vactor_contratado, old.tareas, old.observaciones);

  if not ve_todos_los_partes() then
    -- Un jefe no puede cambiar la revisión ni el autor
    new.revisado_por := old.revisado_por;
    new.revisado_nombre := old.revisado_nombre;
    new.revisado_at := old.revisado_at;
    new.comentario_revision := old.comentario_revision;
    new.creado_por := old.creado_por;
    if new.estado is distinct from old.estado and not (old.estado = 'observado' and new.estado = 'pendiente') then
      new.estado := old.estado;
    end if;
    -- Si edita un parte ya revisado, vuelve a "Por confirmar"
    if cambio_datos and new.obra_id is not null and new.estado in ('confirmado', 'observado') then
      new.estado := 'pendiente';
    end if;
  end if;

  -- Sin obra (obrador) no hay confirmación; con obra nueva y sin estado, queda por confirmar
  if new.obra_id is null then
    new.estado := null;
  elsif new.estado is null then
    new.estado := 'pendiente';
  end if;

  if cambio_datos then
    new.editado_por := auth.uid();
    new.editado_nombre := (select coalesce(nullif(nombre, ''), email) from perfiles where id = auth.uid());
    new.editado_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists parte_editado on partes_diarios;
create trigger parte_editado before update on partes_diarios
  for each row execute function public.parte_editado();
