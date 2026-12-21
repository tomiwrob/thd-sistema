-- =====================================================================
-- THD Argentina - Actualización 021: obras
--   - Nombre de obra (además del número).
--   - Configuración de caños: cantidad y diámetro (materiales del stock de cañería), guardada como lista.
--   - Largo de obra en metros.
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

alter table obras add column if not exists nombre_obra text;
alter table obras add column if not exists largo_m numeric check (largo_m is null or largo_m >= 0);
alter table obras add column if not exists configuracion_canos jsonb not null default '[]'::jsonb;
-- ejemplo de configuracion_canos: [{"material": "PEAD PN8 160mm", "cantidad": 2}, {"material": "Rollo tritubo", "cantidad": 1}]
