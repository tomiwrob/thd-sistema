-- =====================================================================
-- THD Argentina - Actualización 026: contacto y celular de los clientes
--   - La visita de obra guarda el celular del contacto.
--   - El contacto y el celular quedan guardados en la base de clientes (se actualizan con cada visita),
--     para que la próxima visita de ese cliente los traiga solos.
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

alter table clientes add column if not exists contacto text;
alter table clientes add column if not exists celular text;
alter table visitas_obra add column if not exists contacto_celular text;

-- Al guardar una visita, el contacto y el celular pasan al cliente
create or replace function public.visita_actualiza_contacto_cliente()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.cliente_id is not null and (nullif(trim(coalesce(new.contacto_cliente, '')), '') is not null or nullif(trim(coalesce(new.contacto_celular, '')), '') is not null) then
    update clientes set
      contacto = coalesce(nullif(trim(coalesce(new.contacto_cliente, '')), ''), contacto),
      -- si cambió la persona de contacto y no se cargó celular, no se deja el celular del contacto anterior
      celular = case
        when nullif(trim(coalesce(new.contacto_celular, '')), '') is not null then trim(new.contacto_celular)
        when nullif(trim(coalesce(new.contacto_cliente, '')), '') is not null
             and lower(trim(new.contacto_cliente)) is distinct from lower(trim(coalesce(contacto, ''))) then null
        else celular
      end
    where id = new.cliente_id;
  end if;
  return new;
end;
$$;
drop trigger if exists visita_actualiza_contacto_cliente on visitas_obra;
create trigger visita_actualiza_contacto_cliente after insert or update of contacto_cliente, contacto_celular, cliente_id on visitas_obra
  for each row execute function public.visita_actualiza_contacto_cliente();

-- Visitas ya cargadas: se copia el contacto de la más reciente de cada cliente
update clientes c set contacto = v.contacto_cliente
from (
  select distinct on (cliente_id) cliente_id, contacto_cliente
  from visitas_obra where cliente_id is not null and coalesce(trim(contacto_cliente), '') <> ''
  order by cliente_id, created_at desc
) v
where v.cliente_id = c.id and c.contacto is null;
