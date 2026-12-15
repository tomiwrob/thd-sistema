-- =====================================================================
-- THD Argentina - Actualización 010: ubicación GPS del parte diario
-- Se guarda la posición del celular en el momento de sacar la foto del frente de trabajo.
-- Pegar en Supabase > SQL Editor > New query > Run. Se puede repetir sin problema.
-- =====================================================================
alter table partes_diarios add column if not exists gps_lat double precision;
alter table partes_diarios add column if not exists gps_lng double precision;
alter table partes_diarios add column if not exists gps_precision numeric;      -- metros
alter table partes_diarios add column if not exists gps_fecha timestamptz;      -- cuándo se tomó la ubicación
