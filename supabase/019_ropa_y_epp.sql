-- =====================================================================
-- THD Argentina - Actualización 019: stock de ropa de trabajo y EPP (Res. SRT 299/11)
--   - Catálogo de productos (ropa y EPP) con tipo de talle, renovación y stock mínimo.
--   - Movimientos del depósito central: ingresos, entregas a cada trabajador y ajustes.
--   - Talles de cada persona del personal.
--   - Solo los administradores ("Puede editar todo") ven y cargan el stock.
--     Las entregas también las ven los demás usuarios (pestaña EPP de Herramientas).
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

create table if not exists ropa_productos (
  id bigint generated always as identity primary key,
  nombre text not null,
  tipo_modelo text,
  marca text,
  certificacion boolean not null default true,
  tipo_talle text not null default 'unico' check (tipo_talle in ('letras','pantalon','calzado','unico')),
  renovacion_meses int check (renovacion_meses is null or renovacion_meses > 0),
  stock_minimo int not null default 0 check (stock_minimo >= 0),
  activo boolean not null default true,
  orden int not null default 100,
  created_at timestamptz default now()
);
create unique index if not exists ropa_productos_nombre on ropa_productos (lower(nombre), lower(coalesce(tipo_modelo,'')));

create table if not exists ropa_movimientos (
  id bigint generated always as identity primary key,
  fecha date not null default current_date,
  tipo text not null check (tipo in ('ingreso','entrega','ajuste')),
  producto_id bigint not null references ropa_productos(id) on delete restrict,
  talle text not null default 'Único',
  cantidad int not null check (cantidad <> 0),   -- ingreso y entrega: positivo; ajuste: + o -
  personal_id bigint references personal(id) on delete set null,
  equipo_id bigint references equipos(id) on delete set null,   -- equipo de la persona al momento de la entrega
  observaciones text,
  usuario text,
  created_at timestamptz default now(),
  constraint entrega_con_persona check (tipo <> 'entrega' or personal_id is not null),
  constraint cantidad_positiva check (tipo = 'ajuste' or cantidad > 0)
);
create index if not exists ropa_mov_producto on ropa_movimientos (producto_id, talle);
create index if not exists ropa_mov_persona on ropa_movimientos (personal_id, fecha desc);

create or replace view ropa_stock with (security_invoker = true) as
select producto_id, talle,
  sum(case when tipo = 'entrega' then -cantidad else cantidad end)::int as stock,
  sum(case when tipo = 'ingreso' then cantidad else 0 end)::int as ingresado,
  sum(case when tipo = 'entrega' then cantidad else 0 end)::int as entregado
from ropa_movimientos
group by producto_id, talle;

-- Talles de cada persona
alter table personal add column if not exists talle_superior text;   -- remera, camisa, buzo, campera
alter table personal add column if not exists talle_pantalon text;
alter table personal add column if not exists talle_calzado text;

-- ---------- Permisos ----------
alter table ropa_productos enable row level security;
alter table ropa_movimientos enable row level security;
drop policy if exists "aprobados ven productos" on ropa_productos;
drop policy if exists "editores manejan productos" on ropa_productos;
create policy "aprobados ven productos" on ropa_productos for select to authenticated using (tiene_acceso());
create policy "editores manejan productos" on ropa_productos for all to authenticated using (es_editor()) with check (es_editor());

drop policy if exists "ven movimientos" on ropa_movimientos;
drop policy if exists "editores manejan movimientos" on ropa_movimientos;
create policy "ven movimientos" on ropa_movimientos for select to authenticated
  using (es_editor() or (tipo = 'entrega' and tiene_acceso()));
create policy "editores manejan movimientos" on ropa_movimientos for all to authenticated using (es_editor()) with check (es_editor());

-- ---------- Catálogo inicial (ropa: renovación 6 meses / 1 año; EPP de la planilla FR-2017-6.3.2) ----------
insert into ropa_productos (nombre, tipo_modelo, marca, certificacion, tipo_talle, renovacion_meses, orden) values
  ('Remera', null, null, false, 'letras', 6, 10),
  ('Camisa', null, null, false, 'letras', 6, 20),
  ('Pantalón', null, null, false, 'pantalon', 6, 30),
  ('Botines de Seguridad', 'tipo Francés', 'Voran', true, 'calzado', 6, 40),
  ('Buzo', null, null, false, 'letras', 12, 50),
  ('Campera', null, null, false, 'letras', 12, 60),
  ('Camisa Ignífuga', 'Nomex/Dupont', 'Break Fire', true, 'letras', 6, 70),
  ('Pantalón Ignífugo', 'Nomex/Dupont', 'Break Fire', true, 'pantalon', 6, 80),
  ('Botas', 'Pvc', 'Ombu', true, 'calzado', null, 90),
  ('Casco de Seguridad', 'H700', '3M', true, 'unico', null, 100),
  ('Guantes Dieléctricos', 'CLASE 00 2500 volts', 'Glovex', true, 'unico', null, 110),
  ('Antiparras de Seguridad', 'Fahrenheit T.N.W', '3M', true, 'unico', null, 120),
  ('Lente Viruta', 'AP. h/Out', '3M', true, 'unico', null, 130),
  ('Protector Auditivo', 'Peltor Xs -de copa', '3M', true, 'unico', null, 140),
  ('Faja Lumbar', 'Luflex 6', 'Duty P.', true, 'letras', null, 150),
  ('Chaleco Reflectivo', 'Clase II En 471', 'Lube', true, 'unico', null, 160)
on conflict (lower(nombre), lower(coalesce(tipo_modelo,''))) do nothing;

select nombre, tipo_modelo, marca, tipo_talle, renovacion_meses from ropa_productos order by orden;
