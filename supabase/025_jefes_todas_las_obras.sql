-- =====================================================================
-- THD Argentina - Actualización 025: jefes que cargan partes en todas las obras
--   - Para equipos sin obra fija (por ejemplo Obra civil): en Usuarios se tilda "Carga en todas las obras".
--   - Ese jefe puede elegir cualquier obra activa al cargar el parte. El parte queda en el centro de costo de su equipo.
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

alter table perfiles add column if not exists todas_las_obras boolean not null default false;

create or replace function public.puede_cargar_parte_en(p_centro bigint)
returns boolean
language sql stable security definer set search_path = public
as $$
  select puede_cargar_partes() and (
    ve_todos_los_partes()
    or exists (select 1 from perfiles where id = auth.uid() and todas_las_obras)
    or not exists (select 1 from perfil_centros pc where pc.perfil_id = auth.uid())  -- jefe todavía sin centro
    or exists (select 1 from perfil_centros pc where pc.perfil_id = auth.uid() and pc.centro_costo_id = p_centro)
  );
$$;
