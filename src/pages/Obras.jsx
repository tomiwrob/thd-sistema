import { useEffect, useState } from 'react'
import { traducirError } from '../components/CrudTable'
import DocumentosObra from '../components/DocumentosObra'
import { supabase } from '../supabase'
import { usePermisos } from '../permisos'
import { DIAS_LIMPIEZA, claveCliente, exportarExcel, fechaLimpieza, fmtFecha, hoy, useRows } from '../util'

/** Acepta links de Google Maps (maps.google, google.com/maps, goo.gl, maps.app.goo.gl) o coordenadas "-34.6, -58.4". */
export function linkMaps(v) {
  const t = String(v || '').trim()
  if (!t) return ''
  const coords = t.match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/)
  if (coords) return `https://www.google.com/maps?q=${coords[1]},${coords[2]}`
  if (/^https?:\/\//i.test(t)) return t
  if (/^(www\.)?(google\.[a-z.]+\/maps|maps\.google|maps\.app\.goo\.gl|goo\.gl)/i.test(t)) return `https://${t}`
  return null
}

const vacia = () => ({ numero: '', ubicacion: '', cliente: '', centro_costo_id: '', supervisor_id: '', fecha: '', fecha_fin: '', maps_url: '', estado: 'a_realizar' })

export const ESTADOS_OBRA = {
  activa: { label: 'ACTIVA', orden: 0 },
  a_realizar: { label: 'A REALIZAR', orden: 1 },
  finalizada: { label: 'FINALIZADA', orden: 2 },
}
export const estadoObra = (o) => o?.estado || (o?.activa === false ? 'finalizada' : 'activa')
export function CartelObra({ obra }) {
  const e = estadoObra(obra)
  return <span className={`cartel-obra ${e}`}>{ESTADOS_OBRA[e].label}</span>
}
const nombrePerfil = (p) => (p ? p.nombre || p.email : '')

export default function Obras() {
  const { puedeEditar, esSupervisor, userId } = usePermisos()
  const obras = useRows('obras', { order: 'fecha', ascending: false })
  const centros = useRows('centros_costo', { order: 'codigo' })
  const clientes = useRows('clientes', { order: 'nombre' })
  const [perfiles, setPerfiles] = useState([])
  const [pendientes, setPendientes] = useState([])
  const [estado, setEstado] = useState('')
  const [soloMias, setSoloMias] = useState(esSupervisor)
  const [buscar, setBuscar] = useState('')
  const [form, setForm] = useState(null) // null | { ...obra }
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState(null)
  const [docsDe, setDocsDe] = useState(null)
  const [docs, setDocs] = useState([])

  useEffect(() => {
    supabase
      .from('perfiles')
      .select('id,email,nombre,rol')
      .order('nombre')
      .then(({ data }) => setPerfiles(data || []))
    supabase
      .from('partes_diarios')
      .select('id,obra_id')
      .eq('estado', 'pendiente')
      .then(({ data }) => setPendientes(data || []))
    cargarDocs()
  }, [obras.rows])

  function cargarDocs() {
    supabase
      .from('obra_documentos')
      .select('id,obra_id')
      .then(({ data }) => setDocs(data || []))
  }
  const cantDocs = (obraId) => docs.filter((d) => d.obra_id === obraId).length

  const supervisores = perfiles.filter((p) => p.rol === 'supervisor')
  const perfil = (id) => perfiles.find((p) => p.id === id)
  const centro = (id) => centros.rows.find((c) => c.id === id)
  const porConfirmar = (obraId) => pendientes.filter((p) => p.obra_id === obraId).length

  const t = buscar.trim().toLowerCase()
  const lista = obras.rows
    .filter((o) => !estado || estadoObra(o) === estado)
    .filter((o) => !soloMias || o.supervisor_id === userId)
    .filter(
      (o) =>
        !t ||
        [o.numero, o.ubicacion, o.cliente, o.nombre, centro(o.centro_costo_id)?.codigo].some((x) =>
          String(x || '').toLowerCase().includes(t),
        ),
    )
    .sort((a, b) => {
      const ea = estadoObra(a)
      const eb = estadoObra(b)
      if (ea !== eb) return ESTADOS_OBRA[ea].orden - ESTADOS_OBRA[eb].orden
      if (ea === 'a_realizar') return String(a.fecha || '9999').localeCompare(String(b.fecha || '9999'))
      if (ea === 'finalizada') return String(b.finalizada_at || '').localeCompare(String(a.finalizada_at || ''))
      return String(b.fecha || '').localeCompare(String(a.fecha || ''))
    })
  const cuentaEstado = (e) => obras.rows.filter((o) => estadoObra(o) === e).length

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  async function guardar(e) {
    e.preventDefault()
    setMsg(null)
    if (!form.numero.trim() || !form.ubicacion.trim() || !form.centro_costo_id)
      return setMsg('Completá número de obra, ubicación y centro de costo.')
    const maps = linkMaps(form.maps_url)
    if (maps === null) return setMsg('El link de Google Maps no es válido. Pegá el link que da “Compartir” en Google Maps (empieza con https://).')
    if (form.fecha && form.fecha_fin && form.fecha_fin < form.fecha) return setMsg('La fecha de fin no puede ser anterior a la de inicio.')
    let estadoFinal = form.estado || 'activa'
    if (estadoFinal === 'activa' && form.fecha && form.fecha > hoy()) {
      if (window.confirm(`La fecha de inicio (${fmtFecha(form.fecha)}) todavía no llegó. ¿La cargo como “A realizar”?\n\nAceptar: A realizar · Cancelar: dejarla Activa`))
        estadoFinal = 'a_realizar'
    }
    if (estadoFinal === 'a_realizar' && form.id && estadoObra(obras.rows.find((o) => o.id === form.id)) === 'activa') {
      const { count } = await supabase.from('partes_diarios').select('id', { count: 'exact', head: true }).eq('obra_id', form.id)
      if (count && !window.confirm(`Esta obra ya tiene ${count} parte${count > 1 ? 's' : ''} diario${count > 1 ? 's' : ''} cargado${count > 1 ? 's' : ''}. ¿Pasarla igual a “A realizar”? No se van a poder cargar partes hasta que la inicies.`))
        return
    }
    setGuardando(true)
    const fila = {
      numero: form.numero.trim(),
      ubicacion: form.ubicacion.trim(),
      cliente: form.cliente?.trim() || null,
      centro_costo_id: Number(form.centro_costo_id),
      supervisor_id: form.supervisor_id || null,
      fecha: form.fecha || null,
      fecha_fin: form.fecha_fin || null,
      maps_url: maps || null,
      ...(estadoObra(form) === 'finalizada' ? {} : { estado: estadoFinal }),
      nombre: `${form.numero.trim()} - ${form.ubicacion.trim()}`,
    }
    const { error } = form.id
      ? await supabase.from('obras').update(fila).eq('id', form.id)
      : await supabase.from('obras').insert(fila)
    setGuardando(false)
    if (error)
      return setMsg(
        error.code === '23505' || /duplicate|unique/i.test(error.message) ? 'Ya existe una obra con ese número.' : traducirError(error),
      )
    setForm(null)
    obras.reload()
    clientes.reload()
  }

  async function cambiarEstado(o, nuevo) {
    const nombre = `N° ${o.numero || o.nombre}`
    if (
      nuevo === 'finalizada' &&
      !window.confirm(
        `¿Finalizar la obra ${nombre}?\n\nYa no va a aparecer para cargar partes. En ${DIAS_LIMPIEZA} días se borran solas las fotos de sus partes (se conserva la foto del frente de trabajo). La documentación queda hasta que la borren con “Borrar documentos”. Si la reabrís antes, no se borra nada.`,
      )
    )
      return
    if (nuevo === 'activa' && estadoObra(o) === 'a_realizar' && !window.confirm(`¿Iniciar la obra ${nombre}? La fecha de inicio pasa a ser hoy y ya se pueden cargar partes.`))
      return
    const { error } = await supabase.from('obras').update({ estado: nuevo }).eq('id', o.id)
    if (error) return setMsg(traducirError(error))
    if (nuevo === 'finalizada') {
      // Aviso por mail a los administradores con la documentación que se va a borrar
      const { data: ses } = await supabase.auth.getSession()
      fetch('/api/limpieza-obras', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ses?.session?.access_token}` },
        body: JSON.stringify({ obra_id: o.id }),
      }).catch(() => {})
    }
    obras.reload()
  }

  async function borrar(o) {
    const n = cantDocs(o.id)
    if (
      !window.confirm(
        `¿Borrar la obra N° ${o.numero || o.nombre}? Los partes y movimientos de stock quedan, pero sin obra.` +
          (n ? ` También se borran sus ${n} archivos de documentación.` : ''),
      )
    )
      return
    const { data: archivos } = await supabase.from('obra_documentos').select('path').eq('obra_id', o.id)
    const { error } = await supabase.from('obras').delete().eq('id', o.id)
    if (!error && archivos?.length) await supabase.storage.from('fotos').remove(archivos.map((a) => a.path))
    if (error) return setMsg(traducirError(error))
    obras.reload()
  }

  function exportar() {
    exportarExcel(`Obras_${hoy()}.xlsx`, {
      Obras: lista.map((o) => ({
        'N° de obra': o.numero || '',
        Ubicación: o.ubicacion || o.nombre || '',
        Cliente: o.cliente || '',
        'Centro de costo': centro(o.centro_costo_id)?.codigo || '',
        Supervisor: nombrePerfil(perfil(o.supervisor_id)),
        Estado: ESTADOS_OBRA[estadoObra(o)].label,
        'Inicio (aprox. si está a realizar)': fmtFecha(o.fecha),
        'Fin estimado': fmtFecha(o.fecha_fin),
        'Google Maps': o.maps_url || '',
        Finalizada: o.finalizada_at ? fmtFecha(String(o.finalizada_at).slice(0, 10)) : '',
        'Partes por confirmar': porConfirmar(o.id),
        'Archivos de documentación': cantDocs(o.id),
      })),
    })
  }

  return (
    <section className="card">
      <div className="card-head">
        <h3>Obras</h3>
        <div className="row-gap">
          <button className="btn ghost" onClick={exportar} disabled={!lista.length}>
            ⬇ Excel
          </button>
          {puedeEditar && !form && (
            <button className="btn primary" onClick={() => setForm(vacia())}>
              + Nueva obra
            </button>
          )}
        </div>
      </div>

      {form && (
        <form className="form-obra" onSubmit={guardar}>
          <h4>{form.id ? `Editar obra N° ${form.numero}` : 'Nueva obra'}</h4>
          <div className="form-grid">
            <label>
              <span>N° de obra *</span>
              <input required value={form.numero} onChange={(e) => set('numero', e.target.value)} autoFocus />
            </label>
            <label>
              <span>Ubicación *</span>
              <input required value={form.ubicacion} onChange={(e) => set('ubicacion', e.target.value)} placeholder="Ej.: Ruta 5 km 120, Luján" />
            </label>
            <label>
              <span>Link de Google Maps</span>
              <input
                value={form.maps_url || ''}
                onChange={(e) => set('maps_url', e.target.value)}
                placeholder="Pegá el link de “Compartir” de Google Maps"
                inputMode="url"
              />
            </label>
            <label>
              <span>Cliente</span>
              <ClienteInput valor={form.cliente || ''} clientes={clientes.rows} onChange={(v) => set('cliente', v)} />
            </label>
            <label>
              <span>Centro de costo *</span>
              <select required value={form.centro_costo_id} onChange={(e) => set('centro_costo_id', e.target.value)}>
                <option value="">— Elegir —</option>
                {centros.rows.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.codigo} · {c.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Supervisor</span>
              <select value={form.supervisor_id || ''} onChange={(e) => set('supervisor_id', e.target.value)}>
                <option value="">— Sin asignar —</option>
                {supervisores.map((p) => (
                  <option key={p.id} value={p.id}>
                    {nombrePerfil(p)}
                  </option>
                ))}
              </select>
            </label>
            {estadoObra(form) !== 'finalizada' && (
              <div>
                <span className="lbl">Estado *</span>
                <div className="toggle">
                  <button type="button" className={form.estado === 'a_realizar' ? 'on' : ''} onClick={() => set('estado', 'a_realizar')}>
                    A realizar
                  </button>
                  <button type="button" className={form.estado === 'activa' ? 'on in' : ''} onClick={() => set('estado', 'activa')}>
                    Activa (ya empezó)
                  </button>
                </div>
              </div>
            )}
            <label>
              <span>{estadoObra(form) === 'a_realizar' ? 'Fecha aproximada de inicio' : 'Fecha de inicio'}</span>
              <input type="date" value={form.fecha || ''} onChange={(e) => set('fecha', e.target.value)} />
            </label>
            <label>
              <span>Fecha de fin (estimada)</span>
              <input type="date" value={form.fecha_fin || ''} min={form.fecha || undefined} onChange={(e) => set('fecha_fin', e.target.value)} />
            </label>
          </div>
          {!supervisores.length && (
            <p className="aviso">
              Todavía no hay usuarios con rol “Supervisor”. Asignalo en Administración → Usuarios y después elegilo acá.
            </p>
          )}
          {msg && <p className="error">{msg}</p>}
          <div className="form-actions">
            <button className="btn primary" disabled={guardando}>
              {guardando ? 'Guardando…' : form.id ? 'Guardar cambios' : 'Crear obra'}
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setForm(null)
                setMsg(null)
              }}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      <div className="filtros">
        <label>
          <span>Estado</span>
          <select value={estado} onChange={(e) => setEstado(e.target.value)}>
            <option value="">Todas ({obras.rows.length})</option>
            <option value="activa">Activas ({cuentaEstado('activa')})</option>
            <option value="a_realizar">A realizar ({cuentaEstado('a_realizar')})</option>
            <option value="finalizada">Finalizadas ({cuentaEstado('finalizada')})</option>
          </select>
        </label>
        <label>
          <span>Buscar</span>
          <input type="search" placeholder="N°, ubicación, cliente…" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        </label>
        {esSupervisor && (
          <label className="check filtro-check">
            <input type="checkbox" checked={soloMias} onChange={(e) => setSoloMias(e.target.checked)} />
            <span>Solo mis obras</span>
          </label>
        )}
      </div>
      {!form && msg && <p className="error">{msg}</p>}

      {obras.loading ? (
        <p className="muted">Cargando…</p>
      ) : lista.length === 0 ? (
        <p className="muted">{soloMias ? 'No tenés obras asignadas.' : 'No hay obras con este filtro.'}</p>
      ) : (
        <div className="table-wrap">
          <table className="tabla-obras">
            <thead>
              <tr>
                <th>N° obra</th>
                <th>Ubicación</th>
                <th>Cliente</th>
                <th>Centro de costo</th>
                <th>Supervisor</th>
                <th>Inicio / fin</th>
                <th>Por confirmar</th>
                <th>Documentación</th>
                {puedeEditar && <th></th>}
              </tr>
            </thead>
            <tbody>
              {lista.map((o) => {
                const n = porConfirmar(o.id)
                const sup = perfil(o.supervisor_id)
                return (
                  <tr key={o.id} className={o.supervisor_id && o.supervisor_id === userId ? 'fila-mia' : ''}>
                    <td data-label="N° obra">
                      <div className="obra-num">
                        <strong>{o.numero || '—'}</strong>
                        <CartelObra obra={o} />
                      </div>
                      {estadoObra(o) === 'finalizada' && o.finalizada_at && (
                        <div className="muted small limpieza-nota">
                          {o.documentacion_eliminada_at ? 'Documentación borrada' : `Fotos de partes se borran el ${fechaLimpieza(o)}`}
                        </div>
                      )}
                    </td>
                    <td data-label="Ubicación">
                      {o.ubicacion || o.nombre || '—'}
                      {o.maps_url && (
                        <div>
                          <a className="link-maps" href={o.maps_url} target="_blank" rel="noreferrer">
                            📍 Google Maps
                          </a>
                        </div>
                      )}
                    </td>
                    <td data-label="Cliente">{o.cliente || '—'}</td>
                    <td data-label="Centro de costo">{centro(o.centro_costo_id)?.codigo || '—'}</td>
                    <td data-label="Supervisor">{sup ? nombrePerfil(sup) : <span className="muted">Sin asignar</span>}</td>
                    <td data-label="Inicio / fin">
                      <div className="fechas-obra">
                        <span>
                          <span className="muted">{estadoObra(o) === 'a_realizar' ? 'Inicio aprox.' : 'Inicio'}</span>
                          {o.fecha ? fmtFecha(o.fecha) : '—'}
                        </span>
                        <span>
                          <span className="muted">Fin estimado</span>
                          {o.fecha_fin ? fmtFecha(o.fecha_fin) : '—'}
                        </span>
                      </div>
                    </td>
                    <td data-label="Por confirmar">{n ? <span className="pill pend">{n}</span> : '—'}</td>
                    <td data-label="Documentación">
                      <button className="btn small btn-docs" onClick={() => setDocsDe(o)}>
                        📁 {cantDocs(o.id) ? `${cantDocs(o.id)} archivo${cantDocs(o.id) > 1 ? 's' : ''}` : puedeEditar ? 'Cargar' : 'Ver'}
                      </button>
                    </td>
                    {puedeEditar && (
                      <td className="acciones acciones-obra">
                        <div className="acciones-col">
                        <button
                          className="btn small ghost"
                          onClick={() => {
                            setMsg(null)
                            setForm({
                              ...vacia(),
                              ...o,
                              numero: o.numero || '',
                              ubicacion: o.ubicacion || o.nombre || '',
                              centro_costo_id: o.centro_costo_id ? String(o.centro_costo_id) : '',
                              supervisor_id: o.supervisor_id || '',
                              fecha_fin: o.fecha_fin || '',
                              maps_url: o.maps_url || '',
                            })
                            window.scrollTo({ top: 0, behavior: 'smooth' })
                          }}
                        >
                          Editar
                        </button>
                        {estadoObra(o) === 'a_realizar' && (
                          <button className="btn small primary" onClick={() => cambiarEstado(o, 'activa')}>
                            Iniciar
                          </button>
                        )}
                        {estadoObra(o) === 'activa' && (
                          <button className="btn small ghost" onClick={() => cambiarEstado(o, 'finalizada')}>
                            Finalizar
                          </button>
                        )}
                        {estadoObra(o) === 'finalizada' && (
                          <button className="btn small ghost" onClick={() => cambiarEstado(o, 'activa')}>
                            Reabrir
                          </button>
                        )}
                        <button className="btn small danger" onClick={() => borrar(o)}>
                          Borrar
                        </button>
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {docsDe && <DocumentosObra obra={docsDe} onClose={() => setDocsDe(null)} onCambio={() => (cargarDocs(), obras.reload())} />}
    </section>
  )
}

function distancia(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}

/** Campo de cliente con autocompletado desde la base de clientes. */
function ClienteInput({ valor, clientes, onChange }) {
  const clave = claveCliente(valor)
  const existente = clave ? clientes.find((c) => c.clave === clave) : null
  const parecidos =
    clave && !existente && clave.length >= 3
      ? clientes
          .filter((c) => c.clave && (c.clave.includes(clave) || clave.includes(c.clave) || distancia(c.clave, clave) <= 2))
          .slice(0, 3)
      : []
  return (
    <>
      <input
        list="lista-clientes"
        value={valor}
        autoComplete="off"
        placeholder="Escribí para buscar…"
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => existente && existente.nombre !== valor && onChange(existente.nombre)}
      />
      <datalist id="lista-clientes">
        {clientes.map((c) => (
          <option key={c.id} value={c.nombre}>
            {c.cuit || ''}
          </option>
        ))}
      </datalist>
      {clave && (
        <small className={`aviso-cliente ${existente ? 'ok' : 'nuevo'}`}>
          {existente ? (
            existente.nombre === valor ? (
              '✓ Cliente de la base'
            ) : (
              <>✓ Es “{existente.nombre}”: se guarda con ese nombre</>
            )
          ) : parecidos.length ? (
            <>
              ¿Quisiste decir{' '}
              {parecidos.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && ' o '}
                  <button type="button" className="link-btn" onClick={() => onChange(c.nombre)}>
                    {c.nombre}
                  </button>
                </span>
              ))}
              ? Si no, se agrega como cliente nuevo.
            </>
          ) : (
            '+ Cliente nuevo: se agrega a la base al guardar la obra'
          )}
        </small>
      )}
    </>
  )
}
