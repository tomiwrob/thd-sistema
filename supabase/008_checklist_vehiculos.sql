-- =====================================================================
-- THD Argentina - Actualización 008: check list pre uso de vehículos
--   (R-2024 - 5.3 CHECK LIST PRE USO DE CAMIONES Y CAMIONETAS)
--   - Todos los usuarios aprobados pueden cargar y ver check lists.
--   - Solo los "gestores del check list" pueden editarlos, borrarlos y bajar el Excel.
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

-- ---------- Check lists ----------
create table if not exists checklists_vehiculos (
  id bigint generated always as identity primary key,
  fecha date not null default current_date,
  hora time,
  vehiculo_id bigint references vehiculos(id) on delete set null,
  tipo text,                    -- Camión / Camioneta
  patente text,
  marca text,
  vtv date,                     -- vencimiento de la VTV
  conductor_id bigint references personal(id) on delete set null,
  conductor text,               -- nombre del conductor (queda guardado aunque cambie el personal)
  equipo_id bigint references equipos(id) on delete set null,
  km_inicial numeric,
  km_final numeric,
  respuestas jsonb not null default '{}'::jsonb,   -- { "luz_alta": "B", "freno_mano": "R", ... }
  apto boolean not null default true,              -- false si algún punto NN no está en Bien
  necesita_reparacion boolean not null default false,
  motivo text,
  revisado_por text,
  choques text,                 -- observaciones de choques y raspaduras
  usuario text,
  creado_por uuid default auth.uid(),
  created_at timestamptz default now()
);

-- ---------- Gestores: pueden editar, borrar y bajar el Excel ----------
create table if not exists gestores_checklist (
  email text primary key,
  created_at timestamptz default now()
);

insert into gestores_checklist (email) values
  ('alejandrowrob@thdargentina.com.ar'),
  ('belenpiris@thdargentina.com.ar'),
  ('danoc160@gmail.com'),
  ('lucianowrob@thdargentina.com.ar'),
  ('luciodegaspari@thdargentina.com.ar'),
  ('mheinzmann@thdargentina.com.ar'),
  ('pablowrob@thdargentina.com.ar'),
  ('tomaswrob@thdargentina.com.ar')
on conflict (email) do nothing;

create or replace function public.es_gestor_checklist()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from gestores_checklist g
    join auth.users u on lower(u.email) = lower(g.email)
    where u.id = auth.uid()
  );
$$;

-- ---------- Reglas de acceso ----------
alter table checklists_vehiculos enable row level security;
drop policy if exists "aprobados ven" on checklists_vehiculos;
drop policy if exists "aprobados cargan" on checklists_vehiculos;
drop policy if exists "gestores modifican" on checklists_vehiculos;
drop policy if exists "gestores borran" on checklists_vehiculos;
create policy "aprobados ven" on checklists_vehiculos for select to authenticated using (tiene_acceso());
create policy "aprobados cargan" on checklists_vehiculos for insert to authenticated with check (tiene_acceso());
create policy "gestores modifican" on checklists_vehiculos for update to authenticated
  using (es_gestor_checklist()) with check (es_gestor_checklist());
create policy "gestores borran" on checklists_vehiculos for delete to authenticated using (es_gestor_checklist());

alter table gestores_checklist enable row level security;
drop policy if exists "ver gestores" on gestores_checklist;
drop policy if exists "editores agregan gestores" on gestores_checklist;
drop policy if exists "editores quitan gestores" on gestores_checklist;
create policy "ver gestores" on gestores_checklist for select to authenticated using (true);
create policy "editores agregan gestores" on gestores_checklist for insert to authenticated with check (es_editor());
create policy "editores quitan gestores" on gestores_checklist for delete to authenticated using (es_editor());

-- Resultado: gestores y si ya tienen cuenta en la app
select g.email, case when u.id is null then 'todavía sin cuenta' else 'con cuenta' end as estado
from gestores_checklist g left join auth.users u on lower(u.email) = lower(g.email)
order by g.email;
