-- =====================================================================
-- THD Argentina - Actualización 016: obras
--   - Link de Google Maps de la ubicación y fecha de fin estimada.
--   - La categoría de documentación "Otros" pasa a llamarse "Permisos".
--   - La documentación ya no se borra sola: se borra con el botón BORRAR DOCUMENTOS (obras finalizadas).
--     Las fotos de los partes se siguen borrando solas 30 días después de finalizar la obra.
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

alter table obras add column if not exists maps_url text;
alter table obras add column if not exists fecha_fin date;

alter table obra_documentos drop constraint if exists obra_documentos_categoria_check;
update obra_documentos set categoria = 'permisos' where categoria = 'otros';
alter table obra_documentos alter column categoria set default 'permisos';
alter table obra_documentos add constraint obra_documentos_categoria_check
  check (categoria in ('interferencias','planos','fotos','permisos'));
