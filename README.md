# THD Argentina · Sistema de obras

Aplicación web para las obras de THD Argentina:

- **Parte diario**: fecha, obra, cliente, centro de costo, equipo, personal presente (nombre, apellido y DNI), fotos de remitos de vactor, planillas de perforación y ATS. Exporta a Excel (sin fotos).
- **Stock de cañería**: ingresos y egresos de caños PEAD PN8 (110, 160, 200 y 250 mm) y rollos de tritubo, asociados a obras (cliente, ubicación, fecha, centro de costo). Exporta a Excel.
- **Herramientas por centro de costo**: herramientas, EPP, cambios de cubiertas de vehículos y accesorios de máquinas de cada equipo. Exporta a Excel.
- **Administración**: centros de costo, equipos, personal, vehículos y máquinas.

Tecnología: React + Vite, publicada en Vercel, con base de datos, login y fotos en Supabase.

## Puesta en marcha

1. **Base de datos**: en Supabase → *SQL Editor* → *New query*, pegar el contenido de `supabase/schema.sql` y tocar *Run*. Después hacer lo mismo con `supabase/002_cuil_y_datos_grupos_trabajo.sql` (CUIL + carga de centros de costo, personal y vehículos), luego `003_ubicacion_parte_diario.sql` `004_permisos_usuarios.sql` (permisos: cambiar el email de la última línea por el del primer editor) y `005_registro_y_aprobacion.sql` (registro desde la app con aprobación) , `006_chofer_vehiculos.sql` (chofer de cada vehículo), `007_herramientas_planilla.sql` y `008_checklist_vehiculos.sql` (check list pre uso de vehículos), `009_vtv_y_frente_trabajo.sql`, `010_gps_parte_diario.sql` , `011_mantenimiento_flota.sql` (sección Flota: mantenimiento de vehículos y máquinas, formulario FR-2020-4.1.1) , `012_obras_y_supervisores.sql` (sección Obras, rol Supervisor y confirmación de partes) , `013_documentacion_obra.sql` (documentación de obra: interferencias, planos, fotos) , `014_limpieza_obras_finalizadas.sql` (borrado automático 30 días después de finalizar la obra) , `015_estado_obras.sql` (estados A REALIZAR / ACTIVA / FINALIZADA) , `016_obras_maps_fin_permisos.sql` (link de Google Maps, fecha de fin estimada, categoría Permisos) , `017_clientes.sql` (base de datos de clientes) , `018_partes_por_centro.sql` (cada jefe de obra ve solo los partes de su centro de costo) , `019_ropa_y_epp.sql` (stock de ropa de trabajo y EPP, planilla Res. 299/11) , `020_uso_almacenamiento.sql` (espacio usado y aviso al 80 %), `021_obras_nombre_canos_largo.sql` (nombre de obra, configuración de caños y largo), `022_croquis_parte.sql` (croquis en el parte diario), `023_visitas_de_obra.sql` (sección Visita de obra), `024_parte_obrador.sql` (parte diario en obrador), `025_jefes_todas_las_obras.sql` (jefes que cargan en todas las obras), `026_contacto_clientes.sql` (contacto y celular de clientes), `027_checklist_maquinas.sql` (check list & stop work de máquinas) y `028_editar_partes.sql` (editar partes diarios).
2. **Usuarios** (quedan como *jefe de obra*: solo cargan partes diarios; un editor les da permiso desde Administración → Usuarios): en Supabase → *Authentication* → *Users* → *Add user* → *Create new user* (email + contraseña, marcar *Auto Confirm User*). Recomendado: *Authentication → Sign In / Providers* → desactivar *Allow new users to sign up*.
3. **Claves**: en Supabase → *Project Settings* → *API* (o *Data API* / *API Keys*), copiar la *Project URL* y la clave pública (*anon* o *publishable*).
4. **Vercel**: en el proyecto → *Settings* → *Environment Variables*, agregar:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = clave pública
   
   Después *Deployments* → último deploy → *Redeploy*.

## Desarrollo local

```bash
cp .env.example .env.local   # completar las claves
npm install
npm run dev
```

## Aviso por mail de partes diarios

Cada parte nuevo se avisa por mail a los usuarios con permiso **Puede editar todo** (menos al que lo cargó).
Lo envía la función `api/notificar-parte.js` de Vercel, desde una cuenta de Gmail / Google Workspace.
En Vercel → Settings → Environment Variables:

- `GMAIL_USER` = la cuenta que envía (ej.: avisos@thdargentina.com.ar)
- `GMAIL_APP_PASSWORD` = contraseña de aplicación de esa cuenta (Cuenta de Google → Seguridad → Verificación en 2 pasos → Contraseñas de aplicaciones)

## Aviso de VTV por vencer

`api/avisos-vtv.js` corre todos los días a las 9 (hora de Argentina) por el cron de `vercel.json` y avisa por mail a los editores
cuando a un vehículo le falta 1 mes o menos para el vencimiento de la VTV (una vez por cada vencimiento).
Además de `GMAIL_USER` y `GMAIL_APP_PASSWORD`, necesita en Vercel:

- `SUPABASE_SERVICE_ROLE_KEY` = la clave **secret** de Supabase (Project Settings → API Keys → Secret keys). Solo se usa en el servidor.
- `CRON_SECRET` = una contraseña larga inventada (protege la función para que solo la llame el cron de Vercel).
