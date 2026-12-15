-- =====================================================================
-- THD Argentina - Actualización 009
--   1) Vencimiento de VTV en cada vehículo (y registro del último aviso enviado)
--   2) Nueva foto obligatoria del parte diario: "Frente de trabajo"
-- Pegar en Supabase > SQL Editor > New query > Run. Se puede repetir sin problema.
-- =====================================================================
alter table vehiculos add column if not exists vtv_vencimiento date;
alter table vehiculos add column if not exists vtv_aviso_para date;  -- vencimiento por el que ya se mandó el aviso

alter table parte_fotos drop constraint if exists parte_fotos_tipo_check;
alter table parte_fotos add constraint parte_fotos_tipo_check
  check (tipo in ('frente_trabajo','remito_vactor','planilla_perforacion','ats'));
