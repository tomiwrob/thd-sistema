-- =====================================================================
-- THD Argentina - Actualización 027: check list & stop work de máquinas (tuneleras)
--   Formulario R-2022-2.5.1-REV.1 — Flota > Máquinas > Check list.
--   - Todos los usuarios aprobados (jefes de equipo incluidos) cargan y ven los check lists.
--   - Solo los gestores del check list los editan y borran (igual que el de vehículos).
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

create table if not exists checklists_maquinas (
  id bigint generated always as identity primary key,
  fecha date not null default current_date,
  hora time,
  centro_costo_id bigint references centros_costo(id) on delete set null,
  maquina text,
  equipo_id bigint references equipos(id) on delete set null,
  respuestas jsonb not null default '{}'::jsonb,   -- { "manchas_motor": "no", "nivel_aceite_motor": "si", ... }
  stop_work boolean not null default false,          -- true si alguna respuesta obliga a no arrancar / stop work
  observaciones text,
  aclaracion text,                                   -- nombre de quien firma
  usuario text,
  creado_por uuid default auth.uid(),
  created_at timestamptz default now()
);
create index if not exists checklists_maquinas_fecha on checklists_maquinas (fecha desc);

alter table checklists_maquinas enable row level security;
drop policy if exists "aprobados ven" on checklists_maquinas;
drop policy if exists "aprobados cargan" on checklists_maquinas;
drop policy if exists "gestores modifican" on checklists_maquinas;
drop policy if exists "gestores borran" on checklists_maquinas;
create policy "aprobados ven" on checklists_maquinas for select to authenticated using (tiene_acceso());
create policy "aprobados cargan" on checklists_maquinas for insert to authenticated with check (tiene_acceso());
create policy "gestores modifican" on checklists_maquinas for update to authenticated
  using (es_gestor_checklist() or es_editor()) with check (es_gestor_checklist() or es_editor());
create policy "gestores borran" on checklists_maquinas for delete to authenticated using (es_gestor_checklist() or es_editor());
