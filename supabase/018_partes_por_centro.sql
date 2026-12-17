-- =====================================================================
-- THD Argentina - Actualización 018: cada jefe de obra ve solo los partes de su centro de costo
--   - Los centros de costo de cada jefe se asignan en Administración → Usuarios (puede tener más de uno).
--   - El jefe ve los partes de sus centros (y los que cargó él) y solo puede cargar partes en obras/equipos
--     de sus centros. Mientras no tenga centro asignado, ve solo los partes que cargó él.
--   - Administradores y supervisores siguen viendo todos los partes.
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

create table if not exists perfil_centros (
  perfil_id uuid not null references perfiles(id) on delete cascade,
  centro_costo_id bigint not null references centros_costo(id) on delete cascade,
  primary key (perfil_id, centro_costo_id)
);
alter table perfil_centros enable row level security;
drop policy if exists "ver centros de usuarios" on perfil_centros;
drop policy if exists "editores asignan centros" on perfil_centros;
drop policy if exists "editores quitan centros" on perfil_centros;
create policy "ver centros de usuarios" on perfil_centros for select to authenticated
  using (perfil_id = auth.uid() or tiene_acceso());
create policy "editores asignan centros" on perfil_centros for insert to authenticated with check (es_editor());
create policy "editores quitan centros" on perfil_centros for delete to authenticated using (es_editor());

-- ¿El usuario actual ve todos los partes? (administradores y supervisores)
create or replace function public.ve_todos_los_partes()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from perfiles where id = auth.uid() and rol in ('editor','supervisor'));
$$;

-- ¿El usuario actual puede ver un parte de este centro de costo, cargado por esta persona?
create or replace function public.puede_ver_parte(p_centro bigint, p_autor uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select tiene_acceso() and (
    ve_todos_los_partes()
    or (p_autor is not null and p_autor = auth.uid())
    or exists (select 1 from perfil_centros pc where pc.perfil_id = auth.uid() and pc.centro_costo_id = p_centro)
  );
$$;

-- ¿El usuario actual puede cargar un parte en este centro de costo?
create or replace function public.puede_cargar_parte_en(p_centro bigint)
returns boolean
language sql stable security definer set search_path = public
as $$
  select puede_cargar_partes() and (
    ve_todos_los_partes()
    or not exists (select 1 from perfil_centros pc where pc.perfil_id = auth.uid())  -- jefe todavía sin centro
    or exists (select 1 from perfil_centros pc where pc.perfil_id = auth.uid() and pc.centro_costo_id = p_centro)
  );
$$;

-- Visibilidad de un parte por id (para personal, fotos y archivos)
create or replace function public.puede_ver_parte_id(p_parte bigint)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from partes_diarios p
    left join obras o on o.id = p.obra_id
    where p.id = p_parte and puede_ver_parte(coalesce(p.centro_costo_id, o.centro_costo_id), p.creado_por)
  );
$$;

-- Partes viejos sin centro de costo: se completa con el de su obra o su equipo
update partes_diarios p set centro_costo_id = coalesce(
  (select o.centro_costo_id from obras o where o.id = p.obra_id),
  (select e.centro_costo_id from equipos e where e.id = p.equipo_id))
where p.centro_costo_id is null;

-- ---------- Partes ----------
drop policy if exists "todos leen" on partes_diarios;
drop policy if exists "ven partes de su centro" on partes_diarios;
create policy "ven partes de su centro" on partes_diarios for select to authenticated
  using (puede_ver_parte(centro_costo_id, creado_por));

drop policy if exists "editores cargan" on partes_diarios;
create policy "editores cargan" on partes_diarios for insert to authenticated
  with check (puede_cargar_parte_en(centro_costo_id));

-- ---------- Personal y fotos de los partes ----------
drop policy if exists "todos leen" on parte_personal;
drop policy if exists "ven personal de partes visibles" on parte_personal;
create policy "ven personal de partes visibles" on parte_personal for select to authenticated
  using (puede_ver_parte_id(parte_id));
drop policy if exists "editores cargan" on parte_personal;
create policy "editores cargan" on parte_personal for insert to authenticated
  with check (puede_cargar_partes() and puede_ver_parte_id(parte_id));

drop policy if exists "todos leen" on parte_fotos;
drop policy if exists "ven fotos de partes visibles" on parte_fotos;
create policy "ven fotos de partes visibles" on parte_fotos for select to authenticated
  using (puede_ver_parte_id(parte_id));
drop policy if exists "editores cargan" on parte_fotos;
create policy "editores cargan" on parte_fotos for insert to authenticated
  with check (puede_cargar_partes() and puede_ver_parte_id(parte_id));

-- ---------- Archivos de fotos (carpeta partes/<id del parte>/...) ----------
drop policy if exists "fotos todos ven" on storage.objects;
create policy "fotos todos ven" on storage.objects for select to authenticated
  using (
    bucket_id = 'fotos' and tiene_acceso() and (
      name not like 'partes/%'
      or (split_part(name, '/', 2) ~ '^\d+$' and puede_ver_parte_id(split_part(name, '/', 2)::bigint))
    )
  );

-- Resultado: jefes de obra y sus centros de costo
select p.email, p.nombre, string_agg(c.codigo, ', ' order by c.codigo) as centros
from perfiles p
left join perfil_centros pc on pc.perfil_id = p.id
left join centros_costo c on c.id = pc.centro_costo_id
where p.rol = 'jefe_obra'
group by p.id order by p.email;
