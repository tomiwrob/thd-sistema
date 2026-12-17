-- =====================================================================
-- THD Argentina - Actualización 020: uso del espacio (plan gratuito de Supabase)
--   - Función que informa cuánto ocupan los archivos (fotos, documentación) y la base de datos.
--   - Registro de avisos enviados, para no repetir el mail de "espacio casi lleno" todos los días.
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

create or replace function public.uso_almacenamiento()
returns json
language plpgsql stable security definer set search_path = public, storage
as $$
declare
  v json;
begin
  -- Solo administradores (o la tarea automática diaria, que usa la clave de servicio)
  if not (es_editor() or coalesce(auth.role(), '') = 'service_role' or session_user = 'postgres') then
    raise exception 'Solo administradores';
  end if;
  select json_build_object(
    'archivos_bytes', coalesce((select sum(coalesce((metadata->>'size')::bigint, 0)) from storage.objects), 0),
    'archivos_cantidad', (select count(*) from storage.objects),
    'por_carpeta', coalesce((
      select json_agg(json_build_object('carpeta', carpeta, 'bytes', bytes, 'cantidad', cantidad) order by bytes desc)
      from (
        select split_part(name, '/', 1) as carpeta,
               sum(coalesce((metadata->>'size')::bigint, 0)) as bytes,
               count(*) as cantidad
        from storage.objects
        group by 1
      ) t
    ), '[]'::json),
    'base_bytes', pg_database_size(current_database())
  ) into v;
  return v;
end;
$$;
revoke all on function public.uso_almacenamiento() from public, anon;
grant execute on function public.uso_almacenamiento() to authenticated, service_role;

create table if not exists avisos_sistema (
  clave text primary key,
  enviado_at timestamptz,
  valor numeric
);
alter table avisos_sistema enable row level security;
-- (sin políticas: solo la tarea automática, con la clave de servicio, la usa)

select uso_almacenamiento();
