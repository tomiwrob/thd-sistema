-- =====================================================================
-- THD Argentina - Actualización 011: mantenimiento de rodados y maquinarias
--   (FR-2020-4.1.1-REV.1 FORMULARIO MANTENIMIENTO DE RODADOS Y MAQUINARIAS)
--   Sección FLOTA: categoría VEHÍCULOS (check list + mantenimiento) y MÁQUINAS (mantenimiento).
--   - Todos los usuarios aprobados pueden cargar y ver.
--   - Solo los gestores del check list pueden editar, borrar y bajar el Excel.
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

create table if not exists mantenimientos (
  id bigint generated always as identity primary key,
  categoria text not null check (categoria in ('vehiculo', 'maquina')),
  fecha date not null default current_date,
  vehiculo_id bigint references vehiculos(id) on delete set null,          -- categoría vehículo
  centro_costo_id bigint references centros_costo(id) on delete set null,  -- categoría máquina
  vehiculo text,          -- texto que va en "VEHICULO" (marca/modelo o máquina)
  dominio text,
  kilometraje numeric,
  mecanico text check (mecanico in ('Suarez Pablo', 'Gustavo Mengarelli')),
  reparaciones text not null,
  usuario text,
  creado_por uuid default auth.uid(),
  created_at timestamptz default now()
);

create index if not exists mantenimientos_cat_fecha on mantenimientos (categoria, fecha desc);

alter table mantenimientos enable row level security;
drop policy if exists "aprobados ven" on mantenimientos;
drop policy if exists "aprobados cargan" on mantenimientos;
drop policy if exists "gestores modifican" on mantenimientos;
drop policy if exists "gestores borran" on mantenimientos;
create policy "aprobados ven" on mantenimientos for select to authenticated using (tiene_acceso());
create policy "aprobados cargan" on mantenimientos for insert to authenticated with check (tiene_acceso());
create policy "gestores modifican" on mantenimientos for update to authenticated
  using (es_gestor_checklist()) with check (es_gestor_checklist());
create policy "gestores borran" on mantenimientos for delete to authenticated using (es_gestor_checklist());
