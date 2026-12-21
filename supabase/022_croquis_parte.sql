-- =====================================================================
-- THD Argentina - Actualización 022: croquis en el parte diario
--   - Nuevo tipo de archivo "croquis" (opcional) en los partes.
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

alter table parte_fotos drop constraint if exists parte_fotos_tipo_check;
alter table parte_fotos add constraint parte_fotos_tipo_check
  check (tipo in ('frente_trabajo','remito_vactor','planilla_perforacion','ats','croquis'));
