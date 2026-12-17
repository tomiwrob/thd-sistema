-- =====================================================================
-- THD Argentina - Actualización 017: base de datos de clientes
--   - Tabla de clientes (nombre y CUIT) que se usa para autocompletar el cliente de las obras.
--   - Dos nombres son el mismo cliente si coinciden sin tener en cuenta mayúsculas, acentos, espacios,
--     puntos ni guiones (medios o bajos): "Edenor S.A." = "EDENOR SA" = "Ede-nor s.a".
--   - Al guardar una obra con un cliente nuevo, se agrega solo a la base.
--   - Los clientes que ya estaban escritos de distintas formas se unifican con el nombre más usado.
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir.
-- =====================================================================

-- Clave para comparar nombres
create or replace function public.clave_cliente(p text)
returns text
language sql immutable
as $$
  select nullif(regexp_replace(
    translate(lower(coalesce(p, '')),
              'áàäâãéèëêíìïîóòöôõúùüûñç',
              'aaaaaeeeeiiiiooooouuuunc'),
    '[[:space:]._\-–—]+', '', 'g'), '');
$$;

create table if not exists clientes (
  id bigint generated always as identity primary key,
  nombre text not null,
  clave text generated always as (clave_cliente(nombre)) stored,
  cuit text,
  created_at timestamptz default now()
);
create unique index if not exists clientes_clave_unica on clientes (clave);
create unique index if not exists clientes_cuit_unico on clientes ((regexp_replace(cuit, '\D', '', 'g'))) where cuit is not null and cuit <> '';

alter table clientes enable row level security;
drop policy if exists "aprobados ven" on clientes;
drop policy if exists "editores cargan" on clientes;
drop policy if exists "editores modifican" on clientes;
drop policy if exists "editores borran" on clientes;
create policy "aprobados ven" on clientes for select to authenticated using (tiene_acceso());
create policy "editores cargan" on clientes for insert to authenticated with check (es_editor());
create policy "editores modifican" on clientes for update to authenticated using (es_editor()) with check (es_editor());
create policy "editores borran" on clientes for delete to authenticated using (es_editor());

alter table obras add column if not exists cliente_id bigint references clientes(id) on delete restrict;

-- ---------- Clientes que ya estaban en las obras: se unifican con el nombre más usado ----------
insert into clientes (nombre)
select distinct on (clave_cliente(cliente)) trim(regexp_replace(cliente, '\s+', ' ', 'g'))
from (
  select cliente, count(*) over (partition by clave_cliente(cliente), trim(regexp_replace(cliente, '\s+', ' ', 'g'))) as usos, created_at
  from obras
  where clave_cliente(cliente) is not null
) t
order by clave_cliente(cliente), usos desc, created_at desc
on conflict (clave) do nothing;

update obras o set cliente_id = c.id, cliente = c.nombre
from clientes c
where c.clave = clave_cliente(o.cliente) and (o.cliente_id is distinct from c.id or o.cliente is distinct from c.nombre);

-- Los partes diarios muestran el mismo nombre
update partes_diarios p set cliente = c.nombre
from clientes c
where c.clave = clave_cliente(p.cliente) and p.cliente is distinct from c.nombre;

-- ---------- Al guardar una obra: busca el cliente (o lo crea) y usa su nombre ----------
create or replace function public.obra_resolver_cliente()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_id bigint;
  v_nombre text;
begin
  if clave_cliente(new.cliente) is null then
    new.cliente := null;
    new.cliente_id := null;
    return new;
  end if;
  select id, nombre into v_id, v_nombre from clientes where clave = clave_cliente(new.cliente);
  if v_id is null then
    insert into clientes (nombre) values (trim(regexp_replace(new.cliente, '\s+', ' ', 'g')))
    returning id, nombre into v_id, v_nombre;
  end if;
  new.cliente_id := v_id;
  new.cliente := v_nombre;
  return new;
end;
$$;
drop trigger if exists obra_resolver_cliente on obras;
create trigger obra_resolver_cliente before insert or update of cliente on obras
  for each row execute function public.obra_resolver_cliente();

-- ---------- Al cambiar el nombre de un cliente: se actualiza en sus obras y partes ----------
create or replace function public.cliente_renombrado()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.nombre is distinct from old.nombre then
    update obras set cliente = new.nombre where cliente_id = new.id;
    update partes_diarios set cliente = new.nombre
      where obra_id in (select id from obras where cliente_id = new.id) or clave_cliente(cliente) = old.clave;
  end if;
  return new;
end;
$$;
drop trigger if exists cliente_renombrado on clientes;
create trigger cliente_renombrado after update of nombre on clientes
  for each row execute function public.cliente_renombrado();

-- Resultado: clientes y cantidad de obras
select c.nombre, count(o.id) as obras
from clientes c left join obras o on o.cliente_id = c.id
group by c.id order by c.nombre;
