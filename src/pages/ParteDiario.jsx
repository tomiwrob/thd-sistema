import { useEffect, useMemo, useState } from 'react'
import { traducirError } from '../components/CrudTable'
import { usePermisos, usePuedeCargarPartes, usePuedeEditar } from '../permisos'
import { supabase } from '../supabase'
import { comprimirImagen, exportarExcel, fmtFecha, hoy, nombreCompleto, nombreObra, useRows } from '../util'

const TIPOS_FOTO = {
  frente_trabajo: 'Frente de trabajo',
  remito_vactor: 'Remitos de vactor',
  planilla_perforacion: 'Planillas de perforación',
  ats: 'Análisis de tareas seguras (ATS)',
  croquis: 'Croquis (opcional)',
}
const esPdfPath = (path) => /\.pdf$/i.test(path || '')

const inicioMes = () => hoy().slice(0, 8) + '01'

const ESTADOS_PARTE = {
  pendiente: { label: 'Por confirmar', clase: 'pend' },
  confirmado: { label: 'Confirmado', clase: 'ingreso' },
  observado: { label: 'Observado', clase: 'egreso' },
}
function PillEstado({ estado }) {
  const e = ESTADOS_PARTE[estado]
  return e ? <span className={`pill ${e.clase}`}>{e.label}</span> : <span className="muted">—</span>
}
const fechaHora = (t) => (t ? new Date(t).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '')
const avisarCambio = () => window.dispatchEvent(new Event('partes-cambiaron'))

const linkMapa = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`

/** Pide la ubicación del celular (GPS). Devuelve { lat, lng, precision } o lanza un error con un mensaje claro. */
export function pedirUbicacion() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Este dispositivo no permite obtener la ubicación.'))
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, precision: Math.round(p.coords.accuracy), fecha: new Date().toISOString() }),
      (e) =>
        reject(
          new Error(
            e.code === 1
              ? 'No diste permiso de ubicación. Habilitalo para este sitio en el navegador y tocá "Reintentar".'
              : e.code === 3
                ? 'El GPS tardó demasiado. Salí a un lugar abierto y tocá "Reintentar".'
                : 'No se pudo obtener la ubicación. Revisá que el GPS esté activado y tocá "Reintentar".',
          ),
        ),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    )
  })
}

/** Manda el aviso por mail a los editores. Si falla, el parte igual queda guardado. */
async function notificarEditores(parteId) {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) return
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 15000)
    const r = await fetch('/api/notificar-parte', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ parte_id: parteId }),
      signal: ctrl.signal,
    })
    clearTimeout(t)
    const res = await r.json().catch(() => ({}))
    if (!res.enviado) console.warn('Aviso por mail no enviado:', res.motivo || res.error || r.status)
  } catch (e) {
    console.warn('Aviso por mail no enviado:', e.message)
  }
}

export default function ParteDiario({ usuario }) {
  // Un link del mail (?parte=123) abre directamente ese parte
  const [modo, setModo] = useState(() => {
    const id = Number(new URLSearchParams(window.location.search).get('parte'))
    return id ? { tipo: 'ver', id } : { tipo: 'lista' }
  })
  useEffect(() => {
    if (modo.tipo !== 'ver' && window.location.search.includes('parte=')) window.history.replaceState(null, '', window.location.pathname)
  }, [modo])
  const datos = {
    centros: useRows('centros_costo', { order: 'codigo' }),
    equipos: useRows('equipos', { order: 'nombre' }),
    obras: useRows('obras', { order: 'fecha', ascending: false }),
    personal: useRows('personal', { order: 'apellido' }),
  }

  if (modo.tipo === 'nuevo')
    return <NuevoParte datos={datos} usuario={usuario} onListo={() => setModo({ tipo: 'lista' })} />
  if (modo.tipo === 'editar')
    return <EditarParte id={modo.id} datos={datos} usuario={usuario} onListo={() => setModo({ tipo: 'ver', id: modo.id })} />
  if (modo.tipo === 'ver')
    return <VerParte id={modo.id} datos={datos} onVolver={() => setModo({ tipo: 'lista' })} onEditar={() => setModo({ tipo: 'editar', id: modo.id })} />
  return (
    <ListaPartes
      datos={datos}
      onNuevo={() => setModo({ tipo: 'nuevo' })}
      onVer={(id) => setModo({ tipo: 'ver', id })}
      onEditar={(id) => setModo({ tipo: 'editar', id })}
    />
  )
}

/* ---------------------------------------------------------------- Lista */

function ListaPartes({ datos, onNuevo, onVer, onEditar }) {
  const puedeEditar = usePuedeEditar()
  const puedeCargar = usePuedeCargarPartes()
  const { esSupervisor, userId, misCentros } = usePermisos()
  const [filtroEstado, setFiltroEstado] = useState(esSupervisor ? 'mios' : '')
  const [desde, setDesde] = useState(inicioMes())
  const [hasta, setHasta] = useState(hoy())
  const [buscar, setBuscar] = useState('')
  const [partes, setPartes] = useState([])
  const [personal, setPersonal] = useState([])
  const [fotos, setFotos] = useState([])
  const [cargando, setCargando] = useState(true)
  const [msg, setMsg] = useState(null)

  const { obras, equipos, centros } = datos
  const obra = (id) => obras.rows.find((o) => o.id === id)
  const ubicacionDe = (p) => (p.obrador ? 'Obrador' : '') || p.ubicacion || obra(p.obra_id)?.ubicacion || obra(p.obra_id)?.nombre || ''
  const misObras = obras.rows.filter((o) => o.supervisor_id && o.supervisor_id === userId).map((o) => o.id)
  const equipo = (id) => equipos.rows.find((e) => e.id === id)
  const centro = (id) => centros.rows.find((c) => c.id === id)

  async function cargar() {
    setCargando(true)
    let q = supabase.from('partes_diarios').select('*').gte('fecha', desde).lte('fecha', hasta)
    if (buscar.trim()) q = q.ilike('ubicacion', `%${buscar.trim()}%`)
    if (filtroEstado === 'mios') q = q.eq('estado', 'pendiente').in('obra_id', misObras.length ? misObras : [-1])
    else if (filtroEstado) q = q.eq('estado', filtroEstado)
    const { data, error } = await q.order('fecha', { ascending: false }).order('id', { ascending: false })
    if (error) setMsg(error.message)
    const ids = (data || []).map((p) => p.id)
    const [pp, pf] = ids.length
      ? await Promise.all([
          supabase.from('parte_personal').select('*').in('parte_id', ids).order('apellido'),
          supabase.from('parte_fotos').select('id,parte_id,tipo').in('parte_id', ids),
        ])
      : [{ data: [] }, { data: [] }]
    setPartes(data || [])
    setPersonal(pp.data || [])
    setFotos(pf.data || [])
    setCargando(false)
  }

  useEffect(() => {
    cargar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desde, hasta, buscar, filtroEstado, misObras.join(',')])

  const cuenta = (parteId, tipo) => fotos.filter((f) => f.parte_id === parteId && (!tipo || f.tipo === tipo)).length

  async function borrar(p) {
    if (!window.confirm(`¿Eliminar el parte del ${fmtFecha(p.fecha)}? También se borran sus fotos.`)) return
    const { data: fs } = await supabase.from('parte_fotos').select('path').eq('parte_id', p.id)
    if (fs?.length) await supabase.storage.from('fotos').remove(fs.map((f) => f.path))
    const { error } = await supabase.from('partes_diarios').delete().eq('id', p.id)
    if (error) return setMsg(traducirError(error))
    cargar()
  }

  function exportar() {
    const base = (p) => ({
      Fecha: fmtFecha(p.fecha),
      'N° de obra': p.obrador ? 'OBRADOR' : obra(p.obra_id)?.numero || '',
      Cliente: p.cliente || '',
      Ubicación: ubicacionDe(p),
      'Centro de costo': centro(p.centro_costo_id)?.codigo || '',
      Equipo: equipo(p.equipo_id)?.nombre || '',
    })
    const filasPartes = partes.map((p) => {
      const gente = personal.filter((x) => x.parte_id === p.id)
      return {
        ...base(p),
        'Cant. personal': gente.length,
        Personal: gente.map((g) => `${g.apellido}, ${g.nombre}${g.cuil ? ` (CUIL ${g.cuil})` : ''}`).join(' / '),
        'Vactor contratado': p.vactor_contratado ? 'Sí' : 'No',
        'Fotos frente de trabajo': cuenta(p.id, 'frente_trabajo'),
        'Fotos remitos vactor': cuenta(p.id, 'remito_vactor'),
        'Fotos planillas perforación': cuenta(p.id, 'planilla_perforacion'),
        'Fotos ATS': cuenta(p.id, 'ats'),
        'Tareas realizadas': p.tareas || '',
        Observaciones: p.observaciones || '',
        'GPS latitud': p.gps_lat ?? '',
        'GPS longitud': p.gps_lng ?? '',
        'GPS precisión (m)': p.gps_precision ?? '',
        'GPS mapa': p.gps_lat != null ? linkMapa(p.gps_lat, p.gps_lng) : p.obrador ? '' : 'Sin GPS',
        'Cargado por': p.usuario || '',
        Estado: ESTADOS_PARTE[p.estado]?.label || '',
        'Revisado por': p.revisado_nombre || '',
        'Fecha revisión': fechaHora(p.revisado_at),
        'Comentario del supervisor': p.comentario_revision || '',
      }
    })
    const filasPersonal = partes.flatMap((p) =>
      personal
        .filter((x) => x.parte_id === p.id)
        .map((g) => ({ ...base(p), Apellido: g.apellido, Nombre: g.nombre, CUIL: g.cuil || '' })),
    )
    exportarExcel(`Partes_diarios_${desde}_a_${hasta}.xlsx`, {
      'Partes diarios': filasPartes,
      Personal: filasPersonal,
    })
  }

  return (
    <section className="card">
      <div className="card-head">
        <h3>Partes diarios</h3>
        <div className="row-gap">
          <button className="btn ghost" onClick={exportar} disabled={!partes.length}>
            ⬇ Excel
          </button>
          {puedeCargar && (
            <button className="btn primary" onClick={onNuevo}>
              + Nuevo parte
            </button>
          )}
        </div>
      </div>

      {misCentros && (
        <p className={misCentros.length ? 'muted small' : 'aviso'}>
          {misCentros.length
            ? `Ves los partes de ${misCentros.length > 1 ? 'tus centros de costo' : 'tu centro de costo'}: ${misCentros
                .map((id) => datos.centros.rows.find((c) => c.id === id)?.codigo)
                .filter(Boolean)
                .join(', ')}.`
            : 'Todavía no tenés un centro de costo asignado: solo ves los partes que cargaste vos. Pedile a un administrador que te lo asigne.'}
        </p>
      )}
      <div className="filtros">
        <label>
          <span>Desde</span>
          <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label>
          <span>Hasta</span>
          <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
        <label>
          <span>Ubicación</span>
          <input type="search" placeholder="Buscar ubicación…" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        </label>
        <label>
          <span>Estado</span>
          <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
            <option value="">Todos</option>
            {misObras.length > 0 && <option value="mios">Para confirmar por mí</option>}
            <option value="pendiente">Por confirmar</option>
            <option value="observado">Observados</option>
            <option value="confirmado">Confirmados</option>
          </select>
        </label>
      </div>
      {msg && <p className="error">{msg}</p>}

      {cargando ? (
        <p className="muted">Cargando…</p>
      ) : partes.length === 0 ? (
        <p className="muted">{filtroEstado === 'mios' ? 'No tenés partes por confirmar en estas fechas.' : 'No hay partes en estas fechas.'}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Obra</th>
                <th>Ubicación</th>
                <th>Cliente</th>
                <th>Equipo</th>
                <th>Personal</th>
                <th>Fotos</th>
                <th>GPS</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {partes.map((p) => (
                <tr key={p.id}>
                  <td data-label="Fecha">{fmtFecha(p.fecha)}</td>
                  <td data-label="Obra">
                    {p.obrador ? (
                      <span className="pill-obrador">OBRADOR</span>
                    ) : obra(p.obra_id)?.numero ? (
                      <strong>{obra(p.obra_id).numero}</strong>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td data-label="Ubicación">{ubicacionDe(p) || '—'}</td>
                  <td data-label="Cliente">{p.cliente || '—'}</td>
                  <td data-label="Equipo">{equipo(p.equipo_id)?.nombre || '—'}</td>
                  <td data-label="Personal">{personal.filter((x) => x.parte_id === p.id).length}</td>
                  <td data-label="Fotos">{cuenta(p.id)}</td>
                  <td data-label="GPS">
                    {p.gps_lat != null ? (
                      <a href={linkMapa(p.gps_lat, p.gps_lng)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                        📍 Mapa
                      </a>
                    ) : p.obrador ? (
                      <span className="muted">—</span>
                    ) : (
                      <span className="pill egreso">Sin GPS</span>
                    )}
                  </td>
                  <td data-label="Estado">
                    <PillEstado estado={p.estado} />
                  </td>
                  <td className="acciones">
                    <button
                      className={`btn small ${p.estado === 'pendiente' && misObras.includes(p.obra_id) ? 'primary' : ''}`}
                      onClick={() => onVer(p.id)}
                    >
                      {p.estado === 'pendiente' && misObras.includes(p.obra_id) ? 'Revisar' : 'Ver'}
                    </button>
                    {puedeCargar && (
                      <button className="btn small ghost" onClick={() => onEditar(p.id)}>
                        Editar
                      </button>
                    )}
                    {puedeEditar && (
                      <button className="btn small danger" onClick={() => borrar(p)}>
                        Borrar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

/* ---------------------------------------------------------------- Nuevo */

/** Carga el parte con su personal y fotos y abre el mismo formulario en modo edición */
function EditarParte({ id, datos, usuario, onListo }) {
  const [inicial, setInicial] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    ;(async () => {
      const [p, pp, pf] = await Promise.all([
        supabase.from('partes_diarios').select('*').eq('id', id).single(),
        supabase.from('parte_personal').select('*').eq('parte_id', id).order('apellido'),
        supabase.from('parte_fotos').select('*').eq('parte_id', id).order('id'),
      ])
      if (p.error) return setError(p.error.message)
      const fotos = pf.data || []
      if (fotos.length) {
        const { data: urls } = await supabase.storage.from('fotos').createSignedUrls(
          fotos.map((f) => f.path),
          60 * 60,
        )
        fotos.forEach((f, i) => (f.url = urls?.[i]?.signedUrl))
      }
      setInicial({ parte: p.data, personal: pp.data || [], fotos })
    })()
  }, [id])
  if (error) return <p className="error">{error}</p>
  if (!inicial) return <p className="muted">Cargando parte…</p>
  return <NuevoParte datos={datos} usuario={usuario} inicial={inicial} onListo={onListo} />
}

function NuevoParte({ datos, usuario, onListo, inicial }) {
  const editando = Boolean(inicial)
  const pi = inicial?.parte
  const { equipos, centros, personal, obras } = datos
  const { misCentros, todasLasObras: todasCtx, userId, rol } = usePermisos()
  // Se vuelve a leer al abrir el formulario, por si un administrador lo cambió recién
  const [todasLasObras, setTodasLasObras] = useState(!!todasCtx)
  useEffect(() => {
    if (!userId || rol !== 'jefe_obra') return
    supabase
      .from('perfiles')
      .select('todas_las_obras')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data, error }) => !error && data && setTodasLasObras(!!data.todas_las_obras))
  }, [userId, rol])
  // Los jefes con centro asignado solo cargan partes de obras y equipos de sus centros.
  // Los jefes con "Carga en todas las obras" (equipos sin obra fija, como Obra civil) eligen cualquier obra activa.
  const deMisCentros = (centroId) => !misCentros?.length || misCentros.includes(centroId)
  const obrasActivas = obras.rows.filter(
    (o) =>
      (editando && String(o.id) === String(pi.obra_id)) || // al editar, la obra del parte aparece aunque ya no esté activa
      ((o.estado ? o.estado === 'activa' : o.activa !== false) && o.numero && (todasLasObras || deMisCentros(o.centro_costo_id))),
  )
  const [f, setF] = useState(() =>
    editando
      ? {
          fecha: pi.fecha,
          obrador: !!pi.obrador,
          obra_id: pi.obra_id ? String(pi.obra_id) : '',
          ubicacion: pi.obrador ? '' : pi.ubicacion || '',
          cliente: pi.cliente || '',
          centro_costo_id: pi.centro_costo_id ? String(pi.centro_costo_id) : '',
          equipo_id: pi.equipo_id ? String(pi.equipo_id) : '',
          vactor_contratado: !!pi.vactor_contratado,
          tareas: pi.tareas || '',
          observaciones: pi.observaciones || '',
        }
      : {
          fecha: hoy(),
          obrador: false,
          obra_id: '',
          ubicacion: '',
          cliente: '',
          centro_costo_id: '',
          equipo_id: '',
          vactor_contratado: false,
          tareas: '',
          observaciones: '',
        },
  )
  const [presentes, setPresentes] = useState(() =>
    editando ? inicial.personal.map((p) => ({ personal_id: p.personal_id, nombre: p.nombre, apellido: p.apellido, cuil: p.cuil })) : [],
  ) // [{ personal_id, nombre, apellido, cuil }]
  // Fotos ya cargadas (al editar) y las que se marcaron para borrar
  const existentes = editando ? inicial.fotos : []
  const [aBorrar, setABorrar] = useState([])
  const existentesDe = (tipo) => existentes.filter((x) => x.tipo === tipo && !aBorrar.includes(x.id))
  const marcarBorrar = (foto) => setABorrar((xs) => (xs.includes(foto.id) ? xs.filter((x) => x !== foto.id) : [...xs, foto.id]))
  const [extra, setExtra] = useState({ nombre: '', apellido: '', cuil: '' })
  const [archivos, setArchivos] = useState({ frente_trabajo: [], remito_vactor: [], planilla_perforacion: [], ats: [], croquis: [] })
  const [gps, setGps] = useState(() =>
    editando && pi.gps_lat != null
      ? { estado: 'ok', lat: pi.gps_lat, lng: pi.gps_lng, precision: pi.gps_precision, fecha: pi.gps_fecha }
      : { estado: 'nada' },
  ) // nada | buscando | ok | error

  async function tomarUbicacion() {
    setGps({ estado: 'buscando' })
    try {
      setGps({ estado: 'ok', ...(await pedirUbicacion()) })
    } catch (e) {
      setGps({ estado: 'error', mensaje: e.message })
    }
  }
  const [estado, setEstado] = useState(null)
  const [msg, setMsg] = useState(null)

  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const equiposFiltrados = equipos.rows.filter(
    (e) =>
      (todasLasObras || !f.centro_costo_id || String(e.centro_costo_id) === String(f.centro_costo_id)) && deMisCentros(e.centro_costo_id),
  )

  function cambiarObrador(si) {
    setF((x) => ({
      ...x,
      obrador: si,
      obra_id: '',
      ubicacion: '',
      cliente: '',
      centro_costo_id: si && misCentros?.length === 1 ? String(misCentros[0]) : '',
    }))
    if (si) {
      setArchivos((a) => ({ ...a, frente_trabajo: [] }))
      setABorrar((xs) => [...new Set([...xs, ...existentes.filter((x) => x.tipo === 'frente_trabajo').map((x) => x.id)])])
    }
  }
  const centrosElegibles = centros.rows.filter((c) => deMisCentros(c.id))

  function elegirObra(id) {
    const o = obras.rows.find((x) => String(x.id) === String(id))
    if (todasLasObras) {
      // El equipo no depende de la obra: el parte queda en el centro de costo del equipo
      const eq = equipos.rows.find((e) => String(e.id) === String(f.equipo_id))
      setF((x) => ({
        ...x,
        obra_id: id,
        ubicacion: o?.ubicacion || '',
        cliente: o?.cliente || '',
        centro_costo_id: eq ? String(eq.centro_costo_id) : o?.centro_costo_id ? String(o.centro_costo_id) : '',
      }))
      const mios = equipos.rows.filter((e) => deMisCentros(e.centro_costo_id))
      if (!f.equipo_id && misCentros?.length && mios.length === 1) elegirEquipo(mios[0].id)
      return
    }
    const eqs = o ? equipos.rows.filter((e) => e.centro_costo_id === o.centro_costo_id) : []
    setF((x) => ({
      ...x,
      obra_id: id,
      ubicacion: o?.ubicacion || '',
      cliente: o?.cliente || '',
      centro_costo_id: o?.centro_costo_id ? String(o.centro_costo_id) : '',
      equipo_id: eqs.some((e) => String(e.id) === String(x.equipo_id)) ? x.equipo_id : '',
    }))
    if (eqs.length === 1) elegirEquipo(eqs[0].id)
  }

  function elegirEquipo(id) {
    const e = equipos.rows.find((x) => String(x.id) === String(id))
    setF((x) => ({ ...x, equipo_id: id, centro_costo_id: e ? String(e.centro_costo_id) : x.centro_costo_id }))
    const delEquipo = personal.rows.filter((p) => String(p.equipo_id) === String(id))
    setPresentes(delEquipo.map((p) => ({ personal_id: p.id, nombre: p.nombre, apellido: p.apellido, cuil: p.cuil })))
  }

  const estaPresente = (p) => presentes.some((x) => x.personal_id === p.id)
  const togglePersona = (p) =>
    setPresentes((xs) =>
      estaPresente(p)
        ? xs.filter((x) => x.personal_id !== p.id)
        : [...xs, { personal_id: p.id, nombre: p.nombre, apellido: p.apellido, cuil: p.cuil }],
    )

  const delEquipo = personal.rows.filter((p) => f.equipo_id && String(p.equipo_id) === String(f.equipo_id))
  const otros = personal.rows.filter((p) => !delEquipo.includes(p) && !estaPresente(p))
  const agregadosFuera = presentes.filter((x) => !delEquipo.some((p) => p.id === x.personal_id))

  function agregarExtra() {
    if (!extra.nombre || !extra.apellido) return setMsg('Completá nombre y apellido.')
    setMsg(null)
    setPresentes((xs) => [...xs, { personal_id: null, ...extra, cuil: extra.cuil || null }])
    setExtra({ nombre: '', apellido: '', cuil: '' })
  }

  async function guardar(e) {
    e.preventDefault()
    setMsg(null)
    if (f.obrador && !f.centro_costo_id) return setMsg('Elegí el centro de costo del obrador.')
    if (!f.obrador && !f.obra_id) return setMsg('Elegí la obra (o tocá OBRADOR si el equipo no fue a ninguna obra).')
    // Al editar un parte viejo que no tenía foto del frente, no se exige (salvo que pase de obrador a obra)
    const exigeFrente = !editando || existentes.some((x) => x.tipo === 'frente_trabajo') || pi.obrador
    if (!f.obrador && exigeFrente && !archivos.frente_trabajo.length && !existentesDe('frente_trabajo').length) {
      setMsg('Falta la foto del frente de trabajo: es obligatoria.')
      document.getElementById('foto-frente')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    if (gps.estado === 'buscando') return setMsg('Esperá a que termine de registrar la ubicación GPS.')
    if (
      !editando &&
      !f.obrador &&
      gps.estado !== 'ok' &&
      !window.confirm('No se registró la ubicación GPS de la obra. El parte va a quedar marcado "Sin GPS". ¿Guardar igual?')
    )
      return
    if (!presentes.length && !window.confirm('El parte no tiene personal cargado. ¿Guardar igual?')) return
    if (editando) return guardarEdicion()
    setEstado('Guardando parte…')
    const { data: parte, error } = await supabase
      .from('partes_diarios')
      .insert({
        fecha: f.fecha,
        obrador: f.obrador,
        obra_id: f.obrador ? null : Number(f.obra_id),
        ubicacion: f.obrador ? 'Obrador' : f.ubicacion.trim(),
        cliente: f.obrador ? null : f.cliente || null,
        centro_costo_id: f.centro_costo_id ? Number(f.centro_costo_id) : null,
        equipo_id: f.equipo_id ? Number(f.equipo_id) : null,
        vactor_contratado: f.vactor_contratado,
        gps_lat: gps.estado === 'ok' ? gps.lat : null,
        gps_lng: gps.estado === 'ok' ? gps.lng : null,
        gps_precision: gps.estado === 'ok' ? gps.precision : null,
        gps_fecha: gps.estado === 'ok' ? gps.fecha : null,
        tareas: f.tareas || null,
        observaciones: f.observaciones || null,
        usuario,
      })
      .select()
      .single()
    if (error) {
      setEstado(null)
      return setMsg(traducirError(error))
    }

    if (presentes.length) {
      const { error: e2 } = await supabase.from('parte_personal').insert(presentes.map((p) => ({ ...p, parte_id: parte.id })))
      if (e2) {
        setEstado(null)
        return setMsg('El parte se guardó pero falló el personal: ' + e2.message)
      }
    }

    const fallos = await subirNuevas(parte.id)
    setEstado('Avisando a los administradores…')
    await notificarEditores(parte.id)
    setEstado(null)
    if (fallos.length) window.alert(`El parte se guardó, pero no se pudieron subir: ${fallos.join(', ')}`)
    onListo()
  }

  async function guardarEdicion() {
    setEstado('Guardando cambios…')
    const { error } = await supabase
      .from('partes_diarios')
      .update({
        fecha: f.fecha,
        obrador: f.obrador,
        obra_id: f.obrador ? null : Number(f.obra_id),
        ubicacion: f.obrador ? 'Obrador' : f.ubicacion.trim(),
        cliente: f.obrador ? null : f.cliente || null,
        centro_costo_id: f.centro_costo_id ? Number(f.centro_costo_id) : null,
        equipo_id: f.equipo_id ? Number(f.equipo_id) : null,
        vactor_contratado: f.vactor_contratado,
        gps_lat: gps.estado === 'ok' ? gps.lat : null,
        gps_lng: gps.estado === 'ok' ? gps.lng : null,
        gps_precision: gps.estado === 'ok' ? gps.precision : null,
        gps_fecha: gps.estado === 'ok' ? gps.fecha : null,
        tareas: f.tareas || null,
        observaciones: f.observaciones || null,
      })
      .eq('id', pi.id)
    if (error) {
      setEstado(null)
      return setMsg(traducirError(error))
    }
    // Personal: se reemplaza por la lista actual
    setEstado('Guardando personal…')
    const { error: e1 } = await supabase.from('parte_personal').delete().eq('parte_id', pi.id)
    if (!e1 && presentes.length) {
      const { error: e2 } = await supabase.from('parte_personal').insert(presentes.map((p) => ({ ...p, parte_id: pi.id })))
      if (e2) {
        setEstado(null)
        return setMsg('Se guardaron los datos, pero falló el personal: ' + e2.message)
      }
    } else if (e1) {
      setEstado(null)
      return setMsg('Se guardaron los datos, pero no se pudo actualizar el personal: ' + e1.message)
    }
    // Fotos marcadas para borrar
    const borrar = existentes.filter((x) => aBorrar.includes(x.id))
    if (borrar.length) {
      setEstado('Borrando fotos…')
      await supabase.from('parte_fotos').delete().in('id', borrar.map((x) => x.id))
      await supabase.storage.from('fotos').remove(borrar.map((x) => x.path))
    }
    const fallos = await subirNuevas(pi.id)
    setEstado(null)
    if (fallos.length) window.alert(`Los cambios se guardaron, pero no se pudieron subir: ${fallos.join(', ')}`)
    onListo()
  }

  async function subirNuevas(parteId) {
    const lista = Object.entries(archivos)
      .filter(([tipo]) => tipo !== 'remito_vactor' || f.vactor_contratado)
      .flatMap(([tipo, fs]) => fs.map((file) => ({ tipo, file })))
    const fallos = []
    for (let i = 0; i < lista.length; i++) {
      const { tipo, file } = lista[i]
      setEstado(`Subiendo fotos ${i + 1} de ${lista.length}…`)
      const { blob, ext } = await comprimirImagen(file, tipo === 'croquis' ? 2560 : 1600, tipo === 'croquis' ? 0.85 : 0.8)
      const path = `partes/${parteId}/${tipo}-${Date.now()}-${i}.${ext}`
      const up = await supabase.storage
        .from('fotos')
        .upload(path, blob, { contentType: blob.type || (ext === 'pdf' ? 'application/pdf' : 'image/jpeg') })
      if (up.error) {
        fallos.push(file.name)
        continue
      }
      await supabase.from('parte_fotos').insert({ parte_id: parteId, tipo, path })
    }
    return fallos
  }

  return (
    <form className="card" onSubmit={guardar}>
      <div className="card-head">
        <h3>{editando ? `Editar parte diario · ${fmtFecha(pi.fecha)}` : 'Nuevo parte diario'}</h3>
        <button type="button" className="btn ghost" onClick={onListo}>
          ← Volver
        </button>
      </div>

      <h4>Datos de la obra</h4>
      <div className="obrador-toggle">
        <button type="button" className={!f.obrador ? 'active' : ''} onClick={() => cambiarObrador(false)}>
          🚧 En obra
        </button>
        <button type="button" className={f.obrador ? 'active obrador' : ''} onClick={() => cambiarObrador(true)}>
          🏠 OBRADOR
        </button>
      </div>
      {f.obrador && (
        <p className="aviso obrador-aviso">
          <strong>Parte de obrador:</strong> el equipo no fue a ninguna obra hoy. No se cargan obra, ubicación, cliente ni foto del frente de
          trabajo. Elegí el centro de costo que corresponde.
        </p>
      )}
      {!f.obrador && !obras.loading && obrasActivas.length === 0 && (
        <p className="aviso">
          {misCentros?.length
            ? 'No hay obras activas en tu centro de costo. Pedile a un administrador que cree la obra (o que la inicie, si está “A realizar”) en la sección “Obras”.'
            : 'No hay obras activas. Pedile a un administrador que cree la obra (o que la inicie, si está “A realizar”) en la sección “Obras”.'}
        </p>
      )}
      <div className="form-grid">
        <label>
          <span>Fecha *</span>
          <input type="date" required value={f.fecha} onChange={(e) => set('fecha', e.target.value)} />
        </label>
        <label>
          <span>Obra{f.obrador ? '' : ' *'}</span>
          <select
            required={!f.obrador}
            disabled={f.obrador}
            className={f.obrador ? 'anulado' : ''}
            value={f.obra_id}
            onChange={(e) => elegirObra(e.target.value)}
          >
            <option value="">{f.obrador ? '— Obrador —' : '— Elegir —'}</option>
            {obrasActivas.map((o) => (
              <option key={o.id} value={o.id}>
                {nombreObra(o)}
                {o.cliente ? ` · ${o.cliente}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Ubicación</span>
          <input
            readOnly
            disabled={f.obrador}
            className={`solo-lectura ${f.obrador ? 'anulado' : ''}`}
            value={f.obrador ? '' : f.ubicacion}
            placeholder={f.obrador ? 'No corresponde (obrador)' : 'Se completa con la obra'}
          />
        </label>
        <label>
          <span>Cliente</span>
          <input
            readOnly
            disabled={f.obrador}
            className={`solo-lectura ${f.obrador ? 'anulado' : ''}`}
            value={f.obrador ? '' : f.cliente}
            placeholder={f.obrador ? 'No corresponde (obrador)' : 'Se completa con la obra'}
          />
        </label>
        <label>
          <span>Centro de costo{f.obrador ? ' *' : ''}</span>
          {f.obrador ? (
            <select
              required
              value={f.centro_costo_id}
              onChange={(e) =>
                setF((x) => {
                  const eq = equipos.rows.find((q) => String(q.id) === String(x.equipo_id))
                  return { ...x, centro_costo_id: e.target.value, equipo_id: eq && String(eq.centro_costo_id) === e.target.value ? x.equipo_id : '' }
                })
              }
            >
              <option value="">— Elegir —</option>
              {centrosElegibles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.codigo} · {c.nombre}
                </option>
              ))}
            </select>
          ) : (
          <input
            readOnly
            className="solo-lectura"
            value={(() => {
              const c = centros.rows.find((x) => String(x.id) === String(f.centro_costo_id))
              return c ? `${c.codigo} · ${c.nombre}` : ''
            })()}
            placeholder="Se completa con la obra"
          />
          )}
        </label>
        <label>
          <span>Equipo</span>
          <select value={f.equipo_id} onChange={(e) => elegirEquipo(e.target.value)}>
            <option value="">— Elegir —</option>
            {equiposFiltrados.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
          </select>
        </label>
      </div>

      <h4>Personal presente ({presentes.length})</h4>
      {f.equipo_id ? (
        delEquipo.length ? (
          <div className="checks">
            {delEquipo.map((p) => (
              <label key={p.id} className="check">
                <input type="checkbox" checked={estaPresente(p)} onChange={() => togglePersona(p)} />
                <span>
                  {nombreCompleto(p)} {p.funcion && <small>{p.funcion}</small>} {p.cuil && <small>CUIL {p.cuil}</small>}
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p className="muted">Este equipo no tiene personal cargado.</p>
        )
      ) : (
        <p className="muted">Elegí un equipo para cargar su personal automáticamente.</p>
      )}

      {agregadosFuera.length > 0 && (
        <ul className="chips">
          {agregadosFuera.map((p, i) => (
            <li key={i}>
              {p.apellido}, {p.nombre}{p.cuil ? ` · CUIL ${p.cuil}` : ''}
              <button type="button" onClick={() => setPresentes((xs) => xs.filter((x) => x !== p))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="form-grid compact">
        <label>
          <span>Agregar persona de otro equipo</span>
          <select
            value=""
            onChange={(e) => {
              const p = personal.rows.find((x) => String(x.id) === e.target.value)
              if (p) togglePersona(p)
            }}
          >
            <option value="">— Elegir —</option>
            {otros.map((p) => (
              <option key={p.id} value={p.id}>
                {nombreCompleto(p)}{p.cuil ? ` · CUIL ${p.cuil}` : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      <details className="extra">
        <summary>Agregar persona que no está en la base</summary>
        <div className="form-grid compact">
          <label>
            <span>Apellido</span>
            <input value={extra.apellido} onChange={(e) => setExtra({ ...extra, apellido: e.target.value })} />
          </label>
          <label>
            <span>Nombre</span>
            <input value={extra.nombre} onChange={(e) => setExtra({ ...extra, nombre: e.target.value })} />
          </label>
          <label>
            <span>CUIL</span>
            <input value={extra.cuil} placeholder="20-12345678-9" onChange={(e) => setExtra({ ...extra, cuil: e.target.value })} />
          </label>
          <div className="form-actions">
            <button type="button" className="btn" onClick={agregarExtra}>
              Agregar
            </button>
          </div>
        </div>
      </details>

      {!f.obrador && (
        <>
      <h4>Foto del frente de trabajo *</h4>
      <div id="foto-frente" className={`frente ${archivos.frente_trabajo.length || existentesDe('frente_trabajo').length ? 'ok' : ''}`}>
        <SelectorFotos
          label="Frente de trabajo"
          camara
          existentes={existentesDe('frente_trabajo')}
          onQuitarExistente={marcarBorrar}
          files={archivos.frente_trabajo}
          onChange={(fs) => {
            setArchivos((a) => ({ ...a, frente_trabajo: fs }))
            if (fs.length && gps.estado !== 'ok') tomarUbicacion()
          }}
        />
        <p className="muted small">
          Obligatoria. Sacala con la cámara o elegila de la galería: que se vea el lugar y el equipo trabajando. Al agregarla se registra la
          ubicación GPS del celular en ese momento.
        </p>
        <div className={`gps ${gps.estado}`}>
          {gps.estado === 'nada' && <span>📍 La ubicación se registra al agregar la foto.</span>}
          {gps.estado === 'buscando' && <span>📍 Buscando ubicación GPS…</span>}
          {gps.estado === 'ok' && (
            <span>
              📍 Ubicación registrada (precisión ±{gps.precision} m) ·{' '}
              <a href={linkMapa(gps.lat, gps.lng)} target="_blank" rel="noreferrer">
                ver en el mapa
              </a>
            </span>
          )}
          {gps.estado === 'error' && (
            <>
              <span>⚠ {gps.mensaje}</span>
              <button type="button" className="btn small" onClick={tomarUbicacion}>
                Reintentar
              </button>
            </>
          )}
        </div>
      </div>
        </>
      )}

      <h4>Otras fotos</h4>
      <label className="check vactor">
        <input type="checkbox" checked={f.vactor_contratado} onChange={(e) => set('vactor_contratado', e.target.checked)} />
        <span>Se contrató vactor</span>
      </label>
      <div className="fotos-grid">
        {Object.entries(TIPOS_FOTO)
          .filter(([tipo]) => tipo !== 'frente_trabajo' && (tipo !== 'remito_vactor' || f.vactor_contratado))
          .map(([tipo, label]) => (
            <SelectorFotos
              key={tipo}
              label={label}
              files={archivos[tipo]}
              existentes={existentesDe(tipo)}
              onQuitarExistente={marcarBorrar}
              onChange={(fs) => setArchivos((a) => ({ ...a, [tipo]: fs }))}
              accept={tipo === 'croquis' ? 'image/*,application/pdf,.pdf' : undefined}
              ayuda={tipo === 'croquis' ? 'Foto, imagen o PDF del croquis' : undefined}
            />
          ))}
      </div>

      <h4>Detalle del día</h4>
      <div className="form-grid">
        <label className="full">
          <span>Tareas realizadas</span>
          <textarea rows={3} value={f.tareas} onChange={(e) => set('tareas', e.target.value)} />
        </label>
        <label className="full">
          <span>Observaciones</span>
          <textarea rows={2} value={f.observaciones} onChange={(e) => set('observaciones', e.target.value)} />
        </label>
      </div>

      {msg && <p className="error">{msg}</p>}
      <div className="form-actions sticky">
        <button className="btn primary big" disabled={!!estado}>
          {estado || (editando ? 'Guardar cambios' : 'Guardar parte diario')}
        </button>
      </div>
    </form>
  )
}

function SelectorFotos({ label, files, onChange, camara, accept = 'image/*', ayuda, existentes = [], onQuitarExistente }) {
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files])
  const esPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews])

  return (
    <div className="foto-box">
      <div className="foto-head">
        <strong>{label}</strong>
        <div className="foto-botones">
          {camara && (
            <label className="btn small primary">
              📷 Sacar foto
              <input
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(e) => {
                  onChange([...files, ...Array.from(e.target.files || [])])
                  e.target.value = ''
                }}
              />
            </label>
          )}
          <label className={`btn small ${camara ? 'ghost' : ''}`}>
            {camara ? '🖼 Elegir de la galería' : accept.includes('pdf') ? '+ Archivos' : '+ Fotos'}
            <input
              type="file"
              accept={accept}
              multiple
              hidden
              onChange={(e) => {
                onChange([...files, ...Array.from(e.target.files || [])])
                e.target.value = ''
              }}
            />
          </label>
        </div>
      </div>
      {existentes.length > 0 && (
        <div className="thumbs">
          {existentes.map((x) => (
            <div key={x.id} className="thumb ya-cargada" title="Ya cargada">
              {/\.pdf$/i.test(x.path) ? <span className="thumb-pdf">PDF</span> : <img src={x.url} alt="" loading="lazy" />}
              <button type="button" title="Quitar" onClick={() => onQuitarExistente?.(x)}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      {files.length === 0 ? (
        !existentes.length && <p className="muted small">{ayuda || 'Sin fotos'}</p>
      ) : (
        <div className="thumbs">
          {previews.map((u, i) => (
            <div key={u} className="thumb">
              {esPdf(files[i]) ? <span className="thumb-pdf" title={files[i].name}>PDF</span> : <img src={u} alt="" />}
              <button type="button" onClick={() => onChange(files.filter((_, j) => j !== i))}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- Ver */

function VerParte({ id, datos, onVolver, onEditar }) {
  const { puedeCargarPartes } = usePermisos()
  const [parte, setParte] = useState(null)
  const [gente, setGente] = useState([])
  const [fotos, setFotos] = useState([])
  const [version, setVersion] = useState(0)
  const { obras, equipos, centros } = datos

  useEffect(() => {
    ;(async () => {
      const [p, pp, pf] = await Promise.all([
        supabase.from('partes_diarios').select('*').eq('id', id).single(),
        supabase.from('parte_personal').select('*').eq('parte_id', id).order('apellido'),
        supabase.from('parte_fotos').select('*').eq('parte_id', id).order('id'),
      ])
      setParte(p.data)
      setGente(pp.data || [])
      const lista = pf.data || []
      if (lista.length) {
        const { data: urls } = await supabase.storage.from('fotos').createSignedUrls(
          lista.map((f) => f.path),
          60 * 60,
        )
        setFotos(lista.map((f, i) => ({ ...f, url: urls?.[i]?.signedUrl })))
      }
    })()
  }, [id, version])

  if (!parte) return <p className="muted">Cargando…</p>
  const obra = obras.rows.find((o) => o.id === parte.obra_id)

  return (
    <section className="card">
      <div className="card-head">
        <h3>Parte diario · {fmtFecha(parte.fecha)}</h3>
        <div className="row-gap">
          {puedeCargarPartes && onEditar && (
            <button className="btn" onClick={onEditar}>
              ✏️ Editar
            </button>
          )}
          <button className="btn ghost" onClick={onVolver}>
            ← Volver
          </button>
        </div>
      </div>
      {parte.editado_at && (
        <p className="muted small editado-info">
          Editado el {new Date(parte.editado_at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}
          {parte.editado_nombre ? ` por ${parte.editado_nombre}` : ''}
        </p>
      )}
      <Revision
        parte={parte}
        obra={obra}
        equipo={equipos.rows.find((e) => e.id === parte.equipo_id)}
        centro={centros.rows.find((c) => c.id === (obra?.centro_costo_id ?? parte.centro_costo_id))}
        onCambio={() => setVersion((v) => v + 1)}
      />
      <dl className="ficha">
        <dt>Obra</dt>
        <dd>{parte.obrador ? <span className="pill-obrador">OBRADOR</span> : obra?.numero ? `N° ${obra.numero}` : nombreObra(obra) || '—'}</dd>
        <dt>Cliente</dt>
        <dd>{parte.cliente || '—'}</dd>
        <dt>Ubicación</dt>
        <dd>{parte.ubicacion || obra?.ubicacion || obra?.nombre || '—'}</dd>
        <dt>GPS</dt>
        <dd>
          {parte.gps_lat != null ? (
            <>
              ±{parte.gps_precision ?? '?'} m
              {parte.gps_fecha ? ` · ${new Date(parte.gps_fecha).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}` : ''} ·{' '}
              <a href={linkMapa(parte.gps_lat, parte.gps_lng)} target="_blank" rel="noreferrer">
                abrir en Google Maps
              </a>
            </>
          ) : parte.obrador ? (
            '—'
          ) : (
            <span className="pill egreso">Sin GPS</span>
          )}
        </dd>
        <dt>Centro de costo</dt>
        <dd>{centros.rows.find((c) => c.id === parte.centro_costo_id)?.codigo || '—'}</dd>
        <dt>Equipo</dt>
        <dd>{equipos.rows.find((e) => e.id === parte.equipo_id)?.nombre || '—'}</dd>
        <dt>Vactor</dt>
        <dd>{parte.vactor_contratado ? 'Sí' : 'No'}</dd>
        <dt>Tareas</dt>
        <dd className="pre">{parte.tareas || '—'}</dd>
        <dt>Observaciones</dt>
        <dd className="pre">{parte.observaciones || '—'}</dd>
        <dt>Cargado por</dt>
        <dd>{parte.usuario || '—'}</dd>
      </dl>
      {parte.gps_lat != null && (
        <iframe
          className="mapa"
          title="Ubicación GPS del parte"
          loading="lazy"
          src={`https://www.openstreetmap.org/export/embed.html?bbox=${parte.gps_lng - 0.004},${parte.gps_lat - 0.0025},${parte.gps_lng + 0.004},${parte.gps_lat + 0.0025}&layer=mapnik&marker=${parte.gps_lat},${parte.gps_lng}`}
        />
      )}

      <h4>Personal ({gente.length})</h4>
      {gente.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Apellido</th>
                <th>Nombre</th>
                <th>CUIL</th>
              </tr>
            </thead>
            <tbody>
              {gente.map((g) => (
                <tr key={g.id}>
                  <td data-label="Apellido">{g.apellido}</td>
                  <td data-label="Nombre">{g.nombre}</td>
                  <td data-label="CUIL">{g.cuil || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">Sin personal cargado.</p>
      )}

      {parte.fotos_eliminadas_at && (
        <p className="aviso">
          Las fotos de remitos, planillas de perforación y ATS se borraron automáticamente el{' '}
          {new Date(parte.fotos_eliminadas_at).toLocaleDateString('es-AR')}, 30 días después de finalizar la obra. Se conservan la foto del
          frente de trabajo y el croquis.
        </p>
      )}

      {Object.entries(TIPOS_FOTO).map(([tipo, label]) => {
        const fs = fotos.filter((f) => f.tipo === tipo)
        if (!fs.length) return null
        return (
          <div key={tipo}>
            <h4>
              {label.replace(' (opcional)', '')} ({fs.length})
            </h4>
            <div className="thumbs big">
              {fs.map((f) => (
                <a key={f.id} href={f.url} target="_blank" rel="noreferrer" className="thumb">
                  {esPdfPath(f.path) ? <span className="thumb-pdf">PDF</span> : <img src={f.url} alt={label} loading="lazy" />}
                </a>
              ))}
            </div>
          </div>
        )
      })}
    </section>
  )
}

/* ---------------------------------------------------------------- Confirmación del supervisor */

/** Texto para WhatsApp de un parte observado: datos de la obra y la observación. */
function mensajeObservado(parte, obra, equipo, centro) {
  const lineas = [
    '⚠️ *PARTE DIARIO OBSERVADO*',
    '',
    obra?.numero && `*Obra:* N° ${obra.numero}${obra.nombre_obra ? ` · ${obra.nombre_obra}` : ''}`,
    (obra?.ubicacion || parte.ubicacion) && `*Ubicación:* ${obra?.ubicacion || parte.ubicacion}`,
    (obra?.cliente || parte.cliente) && `*Cliente:* ${obra?.cliente || parte.cliente}`,
    centro && `*Centro de costo:* ${centro.codigo}${centro.nombre ? ` · ${centro.nombre}` : ''}`,
    obra?.maps_url && `*Google Maps:* ${obra.maps_url}`,
    `*Fecha del parte:* ${fmtFecha(parte.fecha)}`,
    equipo && `*Equipo:* ${equipo.nombre}`,
    parte.usuario && `*Cargado por:* ${parte.usuario}`,
    '',
    `*Observación:* ${parte.comentario_revision || '—'}`,
    parte.revisado_nombre && `*Observado por:* ${parte.revisado_nombre}`,
    '',
    `Ver el parte: ${window.location.origin}/?parte=${parte.id}`,
  ]
  return lineas.filter((l) => l !== null && l !== undefined && l !== false).join('\n')
}

async function compartirObservado(texto) {
  if (navigator.share) {
    try {
      await navigator.share({ text: texto })
      return
    } catch (e) {
      if (e?.name === 'AbortError') return
    }
  }
  // PC o navegador sin menú de compartir: WhatsApp (o WhatsApp Web) con el mensaje escrito, eligiendo el chat o grupo
  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener')
}

function Revision({ parte, obra, equipo, centro, onCambio }) {
  const { puedeEditar, userId } = usePermisos()
  const [modo, setModo] = useState(null) // null | 'observar' | 'corregir'
  const [texto, setTexto] = useState('')
  const [tareas, setTareas] = useState(parte.tareas || '')
  const [obs, setObs] = useState(parte.observaciones || '')
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState(null)
  if (!parte.estado) return null

  const esSupervisorDeLaObra = Boolean(obra?.supervisor_id) && obra.supervisor_id === userId
  const puedeRevisar = esSupervisorDeLaObra || puedeEditar
  const puedeCorregir = parte.estado === 'observado' && (parte.creado_por === userId || puedeEditar)

  async function llamar(fn, args) {
    setOcupado(true)
    setMsg(null)
    const { error } = await supabase.rpc(fn, args)
    setOcupado(false)
    if (error) return setMsg(error.message)
    setModo(null)
    setTexto('')
    avisarCambio()
    onCambio()
  }

  return (
    <div className={`revision ${parte.estado}`}>
      <div className="revision-head">
        <PillEstado estado={parte.estado} />
        <span>
          {parte.estado === 'pendiente' &&
            (obra?.supervisor_id ? 'Esperando la confirmación del supervisor de la obra.' : 'La obra no tiene supervisor asignado.')}
          {parte.estado === 'confirmado' && `Confirmado por ${parte.revisado_nombre || '—'} · ${fechaHora(parte.revisado_at)}`}
          {parte.estado === 'observado' && `Observado por ${parte.revisado_nombre || '—'} · ${fechaHora(parte.revisado_at)}`}
        </span>
      </div>
      {parte.comentario_revision && (parte.estado === 'observado' || parte.respuesta_correccion) && (
        <p className="revision-texto">
          <strong>Observación:</strong> {parte.comentario_revision}
        </p>
      )}
      {parte.respuesta_correccion && (
        <p className="revision-texto">
          <strong>Corrección del jefe:</strong> {parte.respuesta_correccion}
        </p>
      )}

      {puedeRevisar && parte.estado === 'pendiente' && !modo && (
        <div className="row-gap">
          <button className="btn primary" disabled={ocupado} onClick={() => llamar('revisar_parte', { p_id: parte.id, p_estado: 'confirmado' })}>
            ✓ Confirmar parte
          </button>
          <button className="btn danger" disabled={ocupado} onClick={() => setModo('observar')}>
            Observar
          </button>
        </div>
      )}
      {puedeRevisar && parte.estado !== 'pendiente' && !modo && (
        <div className="row-gap">
          {parte.estado === 'observado' && (
            <button className="btn wsp small" onClick={() => compartirObservado(mensajeObservado(parte, obra, equipo, centro))}>
              🟢 Compartir por WhatsApp
            </button>
          )}
          {parte.estado === 'observado' && (
            <button className="btn ghost small" disabled={ocupado} onClick={() => llamar('revisar_parte', { p_id: parte.id, p_estado: 'confirmado' })}>
              Confirmar igual
            </button>
          )}
          {parte.estado === 'confirmado' && (
            <button className="btn ghost small" disabled={ocupado} onClick={() => setModo('observar')}>
              Pasar a observado
            </button>
          )}
        </div>
      )}
      {modo === 'observar' && (
        <div className="revision-form">
          <label>
            <span>¿Qué hay que corregir? *</span>
            <textarea rows={3} autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ej.: falta la foto del ATS, corregir los metros perforados" />
          </label>
          <div className="row-gap">
            <button
              className="btn danger"
              disabled={ocupado || !texto.trim()}
              onClick={() => llamar('revisar_parte', { p_id: parte.id, p_estado: 'observado', p_comentario: texto })}
            >
              Marcar como observado
            </button>
            <button className="btn ghost" onClick={() => setModo(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {puedeCorregir && !modo && (
        <button className="btn primary" onClick={() => setModo('corregir')}>
          Corregir y reenviar
        </button>
      )}
      {modo === 'corregir' && (
        <div className="revision-form">
          <label>
            <span>Tareas realizadas</span>
            <textarea rows={3} value={tareas} onChange={(e) => setTareas(e.target.value)} />
          </label>
          <label>
            <span>Observaciones</span>
            <textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} />
          </label>
          <label>
            <span>¿Qué corregiste?</span>
            <textarea rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ej.: corregí los metros; el ATS lo entrego en papel" />
          </label>
          <div className="row-gap">
            <button
              className="btn primary"
              disabled={ocupado}
              onClick={() => llamar('corregir_parte', { p_id: parte.id, p_tareas: tareas, p_observaciones: obs, p_respuesta: texto })}
            >
              Reenviar para confirmar
            </button>
            <button className="btn ghost" onClick={() => setModo(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
      {msg && <p className="error">{msg}</p>}
    </div>
  )
}
