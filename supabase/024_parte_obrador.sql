-- =====================================================================
-- THD Argentina - Actualización 024: parte diario en OBRADOR
--   - Cuando el equipo no va a ninguna obra en el día, el parte se carga igual marcado como "obrador":
--     sin obra, ubicación, cliente ni foto del frente de trabajo; el centro de costo lo elige el jefe.
--   - Los partes de obrador no pasan por la confirmación del supervisor (no tienen obra).
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

alter table partes_diarios add column if not exists obrador boolean not null default false;

alter table partes_diarios drop constraint if exists partes_obrador_sin_obra;
alter table partes_diarios add constraint partes_obrador_sin_obra check (not obrador or obra_id is null);
