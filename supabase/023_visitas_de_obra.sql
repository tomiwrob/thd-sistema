-- =====================================================================
-- THD Argentina - Actualización 023: VISITA DE OBRA
--   - Los administradores crean la visita (N° de obra, cliente, contacto, proyecto) y la asignan a un supervisor.
--   - El supervisor asignado la completa: fotos de pozo de ataque y de salida, tipo de cruce, largo,
--     disposición de caños y ubicación (link de Google Maps).
--   - Al completarla se avisa por mail a todos los administradores (lo hace la app).
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

create table if not exists visitas_obra (
  id bigint generated always as identity primary key,
  numero text not null,
  cliente text,
  cliente_id bigint references clientes(id) on delete set null,
  contacto_cliente text,
  supervisor_id uuid references perfiles(id) on delete set null,
  estado text not null default 'pendiente' check (estado in ('pendiente','completada')),
  tipo_cruce text check (tipo_cruce in ('arroyo','calle','ruta','autopista','ffcc')),
  largo_m numeric check (largo_m is null or largo_m >= 0),
  configuracion_canos jsonb not null default '[]'::jsonb,
  maps_url text,
  observaciones text,
  completada_at timestamptz,
  completada_por uuid references perfiles(id) on delete set null,
  completada_nombre text,
  creado_por uuid default auth.uid(),
  created_at timestamptz default now()
);

create table if not exists visita_archivos (
  id bigint generated always as identity primary key,
  visita_id bigint not null references visitas_obra(id) on delete cascade,
  tipo text not null check (tipo in ('proyecto','pozo_ataque','pozo_salida')),
  path text not null,
  nombre text,
  mime text,
  tamano bigint,
  created_at timestamptz default now()
);
create index if not exists visita_archivos_visita on visita_archivos (visita_id);

-- ---------- Permisos ----------
create or replace function public.es_supervisor_de_visita(p_visita bigint)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from visitas_obra where id = p_visita and supervisor_id = auth.uid());
$$;

create or replace function public.puede_ver_visita(p_visita bigint)
returns boolean
language sql stable security definer set search_path = public
as $$
  select es_editor() or es_supervisor_de_visita(p_visita);
$$;

alter table visitas_obra enable row level security;
alter table visita_archivos enable row level security;

drop policy if exists "ven visitas" on visitas_obra;
drop policy if exists "editores cargan visitas" on visitas_obra;
drop policy if exists "editores modifican visitas" on visitas_obra;
drop policy if exists "editores borran visitas" on visitas_obra;
create policy "ven visitas" on visitas_obra for select to authenticated using (es_editor() or supervisor_id = auth.uid());
create policy "editores cargan visitas" on visitas_obra for insert to authenticated with check (es_editor());
create policy "editores modifican visitas" on visitas_obra for update to authenticated using (es_editor()) with check (es_editor());
create policy "editores borran visitas" on visitas_obra for delete to authenticated using (es_editor());

drop policy if exists "ven archivos de visitas" on visita_archivos;
drop policy if exists "cargan archivos de visitas" on visita_archivos;
drop policy if exists "borran archivos de visitas" on visita_archivos;
create policy "ven archivos de visitas" on visita_archivos for select to authenticated using (puede_ver_visita(visita_id));
-- Administradores: cualquier archivo. Supervisor asignado: solo fotos de pozos, mientras la visita está pendiente.
create policy "cargan archivos de visitas" on visita_archivos for insert to authenticated with check (
  es_editor() or (
    tipo in ('pozo_ataque','pozo_salida') and es_supervisor_de_visita(visita_id)
    and exists (select 1 from visitas_obra v where v.id = visita_id and v.estado = 'pendiente')
  )
);
create policy "borran archivos de visitas" on visita_archivos for delete to authenticated using (
  es_editor() or (
    tipo in ('pozo_ataque','pozo_salida') and es_supervisor_de_visita(visita_id)
    and exists (select 1 from visitas_obra v where v.id = visita_id and v.estado = 'pendiente')
  )
);

-- Archivos en el storage (carpeta visitas/<id>/...): solo los ven los administradores y el supervisor asignado
drop policy if exists "fotos todos ven" on storage.objects;
create policy "fotos todos ven" on storage.objects for select to authenticated
  using (
    bucket_id = 'fotos' and tiene_acceso() and (
      (name not like 'partes/%' and name not like 'visitas/%')
      or (name like 'partes/%' and split_part(name, '/', 2) ~ '^\d+$' and puede_ver_parte_id(split_part(name, '/', 2)::bigint))
      or (name like 'visitas/%' and split_part(name, '/', 2) ~ '^\d+$' and puede_ver_visita(split_part(name, '/', 2)::bigint))
    )
  );
drop policy if exists "supervisores borran fotos de su visita" on storage.objects;
create policy "supervisores borran fotos de su visita" on storage.objects for delete to authenticated
  using (
    bucket_id = 'fotos' and name like 'visitas/%' and split_part(name, '/', 2) ~ '^\d+$'
    and es_supervisor_de_visita(split_part(name, '/', 2)::bigint)
  );

-- ---------- Cliente: misma base de clientes que las obras ----------
drop trigger if exists visita_resolver_cliente on visitas_obra;
create trigger visita_resolver_cliente before insert or update of cliente on visitas_obra
  for each row execute function public.obra_resolver_cliente();

create or replace function public.cliente_renombrado_visitas()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.nombre is distinct from old.nombre then
    update visitas_obra set cliente = new.nombre where cliente_id = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists cliente_renombrado_visitas on clientes;
create trigger cliente_renombrado_visitas after update of nombre on clientes
  for each row execute function public.cliente_renombrado_visitas();

-- ---------- El supervisor completa la visita ----------
create or replace function public.completar_visita(
  p_visita bigint, p_tipo_cruce text, p_largo numeric, p_canos jsonb, p_maps text, p_observaciones text default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v visitas_obra;
begin
  select * into v from visitas_obra where id = p_visita;
  if v.id is null then raise exception 'La visita no existe'; end if;
  if not (es_editor() or v.supervisor_id = auth.uid()) then
    raise exception 'Solo el supervisor asignado puede completar esta visita';
  end if;
  if v.estado = 'completada' and not es_editor() then
    raise exception 'La visita ya está completada. Pedile a un administrador que la reabra si hay que corregirla.';
  end if;
  if p_tipo_cruce is null or p_tipo_cruce not in ('arroyo','calle','ruta','autopista','ffcc') then
    raise exception 'Elegí el tipo de cruce';
  end if;
  if p_largo is null or p_largo <= 0 then raise exception 'Cargá el largo en metros'; end if;
  if p_canos is null or jsonb_typeof(p_canos) <> 'array' or jsonb_array_length(p_canos) = 0 then
    raise exception 'Cargá la disposición de caños';
  end if;
  if coalesce(trim(p_maps), '') = '' then raise exception 'Pegá el link de Google Maps de la ubicación'; end if;
  if not exists (select 1 from visita_archivos where visita_id = p_visita and tipo = 'pozo_ataque') then
    raise exception 'Falta la foto del pozo de ataque';
  end if;
  if not exists (select 1 from visita_archivos where visita_id = p_visita and tipo = 'pozo_salida') then
    raise exception 'Falta la foto del pozo de salida';
  end if;

  update visitas_obra set
    tipo_cruce = p_tipo_cruce,
    largo_m = p_largo,
    configuracion_canos = p_canos,
    maps_url = trim(p_maps),
    observaciones = nullif(trim(coalesce(p_observaciones, '')), ''),
    estado = 'completada',
    completada_at = now(),
    completada_por = auth.uid(),
    completada_nombre = (select coalesce(nullif(nombre, ''), email) from perfiles where id = auth.uid())
  where id = p_visita;
end;
$$;
grant execute on function public.completar_visita(bigint, text, numeric, jsonb, text, text) to authenticated;
