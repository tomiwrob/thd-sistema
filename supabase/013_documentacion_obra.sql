-- =====================================================================
-- THD Argentina - Actualización 013: documentación de obra
--   Interferencias, planos, fotos y otros archivos (PDF, JPG, PNG, HEIC) por obra.
--   - Todos los usuarios aprobados ven y descargan.
--   - Solo los administradores ("Puede editar todo") suben y borran.
--   Los archivos se guardan en el bucket privado "fotos", carpeta obras/<id de obra>/.
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

create table if not exists obra_documentos (
  id bigint generated always as identity primary key,
  obra_id bigint not null references obras(id) on delete cascade,
  categoria text not null default 'otros' check (categoria in ('interferencias','planos','fotos','otros')),
  nombre text not null,          -- nombre original del archivo
  path text not null unique,     -- ruta dentro del bucket "fotos"
  tipo text,                     -- tipo de archivo (application/pdf, image/jpeg, ...)
  tamano bigint,                 -- bytes
  descripcion text,
  usuario text,
  subido_por uuid default auth.uid(),
  created_at timestamptz default now()
);
create index if not exists obra_documentos_obra on obra_documentos (obra_id, categoria);

alter table obra_documentos enable row level security;
drop policy if exists "aprobados ven" on obra_documentos;
drop policy if exists "editores suben" on obra_documentos;
drop policy if exists "editores modifican" on obra_documentos;
drop policy if exists "editores borran" on obra_documentos;
create policy "aprobados ven" on obra_documentos for select to authenticated using (tiene_acceso());
create policy "editores suben" on obra_documentos for insert to authenticated with check (es_editor());
create policy "editores modifican" on obra_documentos for update to authenticated using (es_editor()) with check (es_editor());
create policy "editores borran" on obra_documentos for delete to authenticated using (es_editor());

-- Límite por archivo en el bucket: 50 MB (el máximo del plan gratuito de Supabase)
update storage.buckets set file_size_limit = 52428800 where id = 'fotos';
