-- =====================================================================
-- THD Argentina - Actualización 007: herramientas por equipo
-- Fuente: 0128-R-2023-1.2.8-REV0 CONTROL DE STOCK POR EQUIPOS
--         (solo la columna HERRAMIENTAS/MAQUINAS de cada hoja)
-- La fecha de entrega y la patente (hojas de vehículos) quedan en Observaciones.
-- Pegar TODO en Supabase > SQL Editor > New query > Run. Se puede repetir: no duplica.
-- =====================================================================

-- Hoja H510 -> centro de costo H510 (53 herramientas)
insert into herramientas (equipo_id, nombre, cantidad, observaciones)
select eq.id, v.nombre, v.cantidad, v.obs
from (values
  ('Alargue Flexible', 1, null),
  ('Amoladora', 1, null),
  ('Arco de Sierra', 1, null),
  ('Atacarga', 1, 'Entregado 13/12/2023'),
  ('Barreta Grande', 1, null),
  ('Cepillo de alambre', 1, null),
  ('Cinta metrica', 1, null),
  ('Corta Fierro', 1, null),
  ('Escofina', 1, null),
  ('Filtro', 1, null),
  ('Fratacho', 1, null),
  ('Generador', 1, null),
  ('Grasera de Mano', 1, null),
  ('Grasera Neumatica', 1, null),
  ('Grillete', 4, 'Entregado 26/12/2023'),
  ('Handy', 1, 'Entregado 01/11/2024'),
  ('Hidrante', 1, null),
  ('Juego de llaves combinada', 1, 'Entregado 08/05/2023'),
  ('Juego tubo de encastre', 1, 'Entregado 08/05/2023'),
  ('Kit destornillador', 3, 'Entregado 08/05/2023'),
  ('Lave Turbo', 1, null),
  ('Llave Alem 10', 1, null),
  ('Llave Alem 3/8', 1, null),
  ('Llave Alem Chica', 1, null),
  ('Llave Alem Grande', 1, null),
  ('Llave Cadena Grande', 1, null),
  ('Llave caño Bahco 143', 2, 'Entregado 23/09/2024'),
  ('Llave caño Bahco 144 (rota)', 1, 'Entregado 23/09/2024'),
  ('Llave cruz (NCN506)', 1, 'Entregado 07/11/2024'),
  ('Llave francesa 375', 1, null),
  ('Llave para bulones camion', 1, null),
  ('LLaves combinadas', 1, null),
  ('Lona de maquina', 1, null),
  ('Maquina de Soldar', 1, null),
  ('Martillo demoledor', 1, 'Entregado 22/11/2024'),
  ('Masa Chica', 1, null),
  ('Masa de Voleo', 1, null),
  ('Mascara de soldar', 1, 'Entregado 21/09/2023'),
  ('Motobomba', 1, null),
  ('Odometro', 1, null),
  ('Pala Ancha', 2, null),
  ('Pala corazon', 1, null),
  ('Pala de Punta', 2, null),
  ('Perros para amarrar maquina', 1, null),
  ('Pico', 1, null),
  ('Pico de loro', 1, 'Entregado 08/05/2023'),
  ('Pinche', 1, null),
  ('Pinza', 1, null),
  ('Pinza de Punta', 1, null),
  ('Serrucho', 1, 'Entregado 26/04/2024'),
  ('Sombrilla', 1, null),
  ('Taladro de mano', 1, null),
  ('Tenaza', 1, 'Entregado 08/05/2023')
) as v(nombre, cantidad, obs)
cross join (select min(e.id) as id from equipos e join centros_costo c on c.id = e.centro_costo_id where c.codigo = 'H510') as eq
where eq.id is not null
  and not exists (select 1 from herramientas h where h.equipo_id = eq.id and lower(h.nombre) = lower(v.nombre)
                  and coalesce(h.observaciones, '') = coalesce(v.obs, ''));

-- Hoja H520 -> centro de costo H520 (59 herramientas)
insert into herramientas (equipo_id, nombre, cantidad, observaciones)
select eq.id, v.nombre, v.cantidad, v.obs
from (values
  ('Aceitadora neumatica', 1, 'Entregado 26/04/2023'),
  ('Adaptador Alem', 1, 'Entregado 26/04/2023'),
  ('Agujereadora', 1, null),
  ('Alargue 10 mts', 1, 'Entregado 26/04/2023'),
  ('Alicate', 1, 'Entregado 26/04/2023'),
  ('Amoladora', 1, 'Entregado 26/04/2023'),
  ('Atacarga con tranca', 5, 'Entregado 26/06/2023'),
  ('Barreta', 2, 'Entregado 26/04/2023'),
  ('Cadena', 2, 'Entregado 14/06/2023'),
  ('Caja de tubos', 1, 'Entregado 26/04/2023'),
  ('Cinta metrica', 1, 'Entregado 28/05/2024'),
  ('Corta fierro', 1, 'Entregado 26/04/2023'),
  ('Criquet 10 tns', 1, 'Entregado 26/04/2023'),
  ('Criquet carrito 3 tns', 1, 'Entregado 26/04/2023'),
  ('Electrofusionadora', 1, 'Entregado 24/01/2024'),
  ('Engrasadora', 1, 'Entregado 26/04/2023'),
  ('Espatula', 1, null),
  ('Fusinador a tope 160mm', 1, 'Entregado 03/06/2024'),
  ('Generador', 1, 'Entregado 08/03/2024'),
  ('Grillete', 10, 'Entregado 04/07/2025'),
  ('Grupo electrogeno', 1, 'Entregado 26/04/2023'),
  ('Hacha de voleo', 1, 'Entregado 26/04/2023'),
  ('Handie', 1, 'Entregado 01/11/2024'),
  ('Hidrante', 1, 'Entregado 26/04/2023'),
  ('Keblar', 1, 'Entregado 29/01/2024'),
  ('Kit destornillador', 1, 'Entregado 26/04/2023'),
  ('Llave ajustable 15"', 1, 'Entregado 27/04/2026'),
  ('Llave Bahco 144', 1, 'Entregado 26/04/2023'),
  ('Llave de caño Bahco', 1, 'Entregado 12/09/2025'),
  ('Llave de fuerzas para tubos', 1, 'Entregado 26/04/2023'),
  ('Llave francesa 12"', 1, 'Entregado 01/09/2025'),
  ('Llave rueda', 1, 'Entregado 26/04/2023'),
  ('Llaves Allen varias', 1, 'Entregado 26/04/2023'),
  ('Llaves combinadas', 38, 'Entregado 26/04/2023'),
  ('Llaves tubos', 9, 'Entregado 26/04/2023'),
  ('Malacate de 500 kg', 1, 'Entregado 26/04/2023'),
  ('Manguera de 2''''', 1, '40 mts · Entregado 26/04/2023'),
  ('Manguera de aire', 1, '10 mts · Entregado 26/04/2023'),
  ('Martillo bolita', 1, 'Entregado 26/04/2023'),
  ('Martillo demoledor', 1, 'Entregado 12/11/2024'),
  ('Maza chica 5kg', 1, 'Entregado 26/04/2023'),
  ('Maza de mano 2kg', 1, 'Entregado 26/04/2023'),
  ('Maza de voleo', 1, 'Entregado 26/04/2023'),
  ('Motobomba', 1, 'Entregado 02/05/2024'),
  ('Pala ancha', 2, 'Entregado 26/04/2023'),
  ('Pala corazon', 2, 'Entregado 26/04/2023'),
  ('Pala de punta', 2, 'Entregado 03/11/2025'),
  ('Palanca para tubos 1/2', 1, null),
  ('Perro', 2, 'Entregado 14/06/2023'),
  ('Pico', 2, 'Entregado 26/04/2023'),
  ('Pico de loro 225', 1, 'Entregado 04/12/2023'),
  ('Pinza taller', 1, 'Entregado 01/09/2025'),
  ('Pinzas Seguer', 3, 'Entregado 26/04/2023'),
  ('Pistola de aire', 1, 'Entregado 26/04/2023'),
  ('Puesta a tierra', 1, 'Entregado 26/04/2023'),
  ('Punta', 1, 'Entregado 01/02/2024'),
  ('Serrucho', 1, 'Entregado 04/07/2025'),
  ('Sierra de mano', 1, 'Entregado 04/12/2023'),
  ('Taladro de mano', 1, 'Entregado 26/04/2023')
) as v(nombre, cantidad, obs)
cross join (select min(e.id) as id from equipos e join centros_costo c on c.id = e.centro_costo_id where c.codigo = 'H520') as eq
where eq.id is not null
  and not exists (select 1 from herramientas h where h.equipo_id = eq.id and lower(h.nombre) = lower(v.nombre)
                  and coalesce(h.observaciones, '') = coalesce(v.obs, ''));

-- Hoja H520 IR -> centro de costo H520IR (54 herramientas)
insert into herramientas (equipo_id, nombre, cantidad, observaciones)
select eq.id, v.nombre, v.cantidad, v.obs
from (values
  ('Adaptador allen', 1, 'Entregado 03/06/2024'),
  ('Agujereadora', 1, 'Entregado 03/06/2024'),
  ('Alargue 10mts', 1, 'Entregado 03/06/2024'),
  ('Alicate Articulado multi', 1, 'Entregado 03/06/2024'),
  ('Amoladora', 1, 'Entregado 03/06/2024'),
  ('Babiluz', 1, 'Entregado 03/06/2024'),
  ('Cadena para perros', 2, 'Entregado 03/06/2024'),
  ('Caja de herramientas', 1, 'Entregado 19/07/2024'),
  ('Cepillo alambre', 1, null),
  ('Cinta metrica', 1, 'Entregado 03/06/2024'),
  ('Conservadora', 1, 'Entregado 03/06/2024'),
  ('Corta hierro/punta', 2, 'Entregado 03/06/2024'),
  ('Crique carro 2 tn', 1, 'Entregado 12/09/2025'),
  ('Criquera 1/2"', 1, 'Entregado 03/06/2024'),
  ('Destornillador mango goma juego 6 (5 en total)', 1, 'Entregado 03/06/2024'),
  ('Destornillador planos', 4, 'Entregado 03/06/2024'),
  ('Detector SET completo', 1, 'Entregado 03/06/2024'),
  ('Escobillon', 1, 'Entregado 03/06/2024'),
  ('Faja levanta carga', 6, 'Entregado 04/10/2024'),
  ('Fusionadora a Tope', 1, 'Entregado 03/06/2024'),
  ('Giraloco', 1, 'Entregado 03/06/2024'),
  ('Grasera', 1, 'Entregado 03/06/2024'),
  ('Grillete', 6, 'Entregado 03/06/2024'),
  ('Grupo electrogeno', 1, 'Entregado 03/06/2024'),
  ('Handie', 2, 'Entregado 03/06/2024'),
  ('Hidrante', 1, 'Entregado 03/06/2024'),
  ('Juego de llaves allen 7 a 14mm', 7, 'Entregado 03/06/2024'),
  ('Keblar', 1, 'Entregado 03/06/2024'),
  ('Llave Bahco 143/144', 2, 'Entregado 12/09/2025'),
  ('Llave combinada (9 a 32mm)', 1, 'Entregado 03/06/2024'),
  ('Llave crique 1/2', 1, 'Entregado 03/06/2024'),
  ('Llave criquet chica', 1, 'Entregado 03/06/2024'),
  ('Llave francesa 15 y 12', 1, 'Entregado 03/06/2024'),
  ('Llaves tubos (22 a 30, 5, 16, 32, 38, 41, 42, 46 y de 10 a 19)', 1, 'Entregado 03/06/2024'),
  ('Mango de pala', 1, 'Entregado 07/02/2025'),
  ('Martillo demoledor', 1, 'Entregado 04/10/2024'),
  ('Maza', 1, 'Entregado 03/06/2024'),
  ('Maza de voleo', 1, 'Entregado 03/06/2024'),
  ('Mechas 14mm', 2, 'Entregado 03/06/2024'),
  ('Motobomba', 1, 'Entregado 03/06/2024'),
  ('Pala ancha', 1, 'Entregado 03/06/2024'),
  ('Pala corazon', 1, 'Entregado 03/06/2024'),
  ('Pala de punta', 2, 'Entregado 03/06/2024'),
  ('Perro', 2, 'Entregado 03/06/2024'),
  ('Pico', 1, 'Entregado 03/06/2024'),
  ('Pico de loro 225', 1, 'Entregado 03/06/2024'),
  ('Pinza saca Sequer', 1, 'Entregado 03/06/2024'),
  ('Pinza universal 7"', 1, 'Entregado 03/06/2024'),
  ('Serrucho', 1, 'Entregado 03/06/2024'),
  ('Sierra de mano', 1, 'Entregado 03/06/2024'),
  ('Soga', 2, 'Entregado 18/10/2024'),
  ('Sonda Nº de serie 1018819ST', 1, 'Entregado 19/06/2024'),
  ('Tenaza', 1, 'Entregado 03/06/2024'),
  ('Tracas', 2, 'Entregado 03/06/2024')
) as v(nombre, cantidad, obs)
cross join (select min(e.id) as id from equipos e join centros_costo c on c.id = e.centro_costo_id where c.codigo = 'H520IR') as eq
where eq.id is not null
  and not exists (select 1 from herramientas h where h.equipo_id = eq.id and lower(h.nombre) = lower(v.nombre)
                  and coalesce(h.observaciones, '') = coalesce(v.obs, ''));

-- Hoja H532 -> centro de costo H532 (52 herramientas)
insert into herramientas (equipo_id, nombre, cantidad, observaciones)
select eq.id, v.nombre, v.cantidad, v.obs
from (values
  ('Adaptador 3/4 a 1 1/2', 1, 'Entregado 01/05/2023'),
  ('Agujereadora', 1, 'Entregado 01/05/2023'),
  ('Alargue 10mts', 1, 'Entregado 29/05/2024'),
  ('Alicate', 1, 'Entregado 12/01/2024'),
  ('Amoladora', 1, 'Entregado 24/09/2025'),
  ('Arnes c/ cabo y linea vida', 2, 'Entregado 29/05/2024'),
  ('Bahco 144 - 143', 2, 'Entregado 07/02/2024'),
  ('Cepillo de acero', 1, null),
  ('Cinta metrica', 1, null),
  ('Corta Fierro', 1, null),
  ('Criquera', 1, null),
  ('Destornillador (3planos y 3 philip)', 1, null),
  ('Detector', 1, 'Entregado 11/11/2024'),
  ('Generador', 1, 'Entregado 27/09/2024'),
  ('Keblar', 1, 'Entregado 09/12/2024'),
  ('Juego de Alen (10,8,6,5,4,3, 2.5,2.15)', 1, 'Entregado 12/01/2024'),
  ('Juego de Tubo criquera y prolongador (9 al 20, 22,24,27,30,32)', 1, 'Entregado 12/01/2024'),
  ('Llave alen (8,10,12,14)', 4, null),
  ('Llave Alen 14mm y 16mm', 2, 'Entregado 31/05/2024'),
  ('Llave Bhaco (141 y 142)', 2, null),
  ('Llave criquera de 3/4 con reductor a media', 1, null),
  ('Llave francesa (12 y 15)', 2, null),
  ('Llave tapones 160mm', 1, 'Entregado 31/05/2024'),
  ('Llaves fijas (19,20 a la 25, 27, 28, 29, 30, 32 y 34)', 1, 'Entregado 12/01/2024'),
  ('Llaves Stilson Truper 36"', 2, 'Entregado 05/10/2026'),
  ('Manta de fuerza', 1, null),
  ('Maza Chica', 1, null),
  ('Maza de voleo', 1, 'Entregado 01/05/2023'),
  ('Motobomba', 1, 'Entregado 31/05/2024'),
  ('Odometro', 1, 'Entregado 29/05/2024'),
  ('Pala ancha', 2, null),
  ('Pala Corazon', 1, null),
  ('Pala corazon', 1, 'Entregado 01/05/2023'),
  ('Pala de punta', 1, null),
  ('Pala de punta', 1, 'Entregado 01/05/2023'),
  ('Pico', 1, 'Entregado 01/05/2023'),
  ('Pico', 1, null),
  ('Pico de Loro', 1, 'Entregado 12/01/2024'),
  ('Picel mecanico', 2, 'Entregado 24/09/2025'),
  ('Pinza', 1, null),
  ('Pinza de Punta', 1, null),
  ('Pinza saca seguer', 2, null),
  ('Prolongador de 1/2', 3, null),
  ('Punta', 1, null),
  ('Raspador para caños', 1, 'Entregado 03/05/2024'),
  ('Serrucho', 1, 'Entregado 30/11/2024'),
  ('Sierra', 1, null),
  ('Tapones 160mm', 2, 'Entregado 31/05/2024'),
  ('Tenaza', 1, null),
  ('Tubo alen (12,8, 3/8, 7/16,10,14,9/16,7,5/16,1/2,5,89-185,8/8,17)', 1, null),
  ('Tubos (19,21,22,23,24,26,27,29,30,32,35,36,38,41,46,50)', 1, null),
  ('Valija de Tubo 3/4', 1, null)
) as v(nombre, cantidad, obs)
cross join (select min(e.id) as id from equipos e join centros_costo c on c.id = e.centro_costo_id where c.codigo = 'H532') as eq
where eq.id is not null
  and not exists (select 1 from herramientas h where h.equipo_id = eq.id and lower(h.nombre) = lower(v.nombre)
                  and coalesce(h.observaciones, '') = coalesce(v.obs, ''));

-- Hoja OBRA CIVIL -> centro de costo OC (8 herramientas)
insert into herramientas (equipo_id, nombre, cantidad, observaciones)
select eq.id, v.nombre, v.cantidad, v.obs
from (values
  ('Cinta metrica', 1, 'Entregado 28/05/2024'),
  ('Electro fusionadora', 1, 'Entregado 26/01/2024'),
  ('Fusionadora a tope', 1, 'Entregado 26/01/2024'),
  ('Jabalina grupo', 1, null),
  ('Keblar', 1, 'Entregado 21/02/2024'),
  ('Masa 8kg', 1, 'Entregado 05/03/2025'),
  ('Pico', 1, 'Entregado 05/03/2025'),
  ('Tenaza', 1, 'Entregado 07/12/2023')
) as v(nombre, cantidad, obs)
cross join (select min(e.id) as id from equipos e join centros_costo c on c.id = e.centro_costo_id where c.codigo = 'OC') as eq
where eq.id is not null
  and not exists (select 1 from herramientas h where h.equipo_id = eq.id and lower(h.nombre) = lower(v.nombre)
                  and coalesce(h.observaciones, '') = coalesce(v.obs, ''));

-- Hoja KJH829 -> centro de costo H510 (4 herramientas)
insert into herramientas (equipo_id, nombre, cantidad, observaciones)
select eq.id, v.nombre, v.cantidad, v.obs
from (values
  ('Caja de herramientas', 1, 'Vehículo KJH829 · Entregado 19/07/2024'),
  ('Faja atacarga', 4, 'Vehículo KJH829'),
  ('Laves combinadas 24mm', 2, 'Vehículo KJH829 · Entregado 06/10/2025'),
  ('Cadena atacarga', 2, 'Vehículo KJH829 · Entregado 31/10/2025')
) as v(nombre, cantidad, obs)
cross join (select min(e.id) as id from equipos e join centros_costo c on c.id = e.centro_costo_id where c.codigo = 'H510') as eq
where eq.id is not null
  and not exists (select 1 from herramientas h where h.equipo_id = eq.id and lower(h.nombre) = lower(v.nombre)
                  and coalesce(h.observaciones, '') = coalesce(v.obs, ''));

-- Hoja FPG190 -> centro de costo LOG (6 herramientas)
insert into herramientas (equipo_id, nombre, cantidad, observaciones)
select eq.id, v.nombre, v.cantidad, v.obs
from (values
  ('Atacarga con cadenas (perros)', 2, 'Vehículo FPG190 · Entregado 29/05/2024'),
  ('Fajas atacarga con criquera', 3, 'Vehículo FPG190 · Entregado 29/05/2024'),
  ('Conos', 5, 'Vehículo FPG190 · Entregado 29/05/2024'),
  ('Escobillon', 1, 'Vehículo FPG190 · Entregado 29/05/2024'),
  ('Candados 50mm', 2, 'Vehículo FPG190 · Entregado 19/07/2024'),
  ('Llave de rueda', 1, 'Vehículo FPG190 · Entregado 26/07/2024')
) as v(nombre, cantidad, obs)
cross join (select min(e.id) as id from equipos e join centros_costo c on c.id = e.centro_costo_id where c.codigo = 'LOG') as eq
where eq.id is not null
  and not exists (select 1 from herramientas h where h.equipo_id = eq.id and lower(h.nombre) = lower(v.nombre)
                  and coalesce(h.observaciones, '') = coalesce(v.obs, ''));

-- Resumen: herramientas cargadas por centro de costo
select c.codigo, e.nombre as equipo, count(h.id) as herramientas, coalesce(sum(h.cantidad), 0) as unidades
from centros_costo c join equipos e on e.centro_costo_id = c.id
left join herramientas h on h.equipo_id = e.id
group by c.codigo, e.nombre order by c.codigo;
