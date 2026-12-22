import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { usePermisos } from '../permisos'
import { MATERIALES, claveCliente, exportarExcel, fmtFecha, hoy, textoCanos, useRows } from '../util'
import { ClienteInput, linkMaps } from './Obras'
import { pedirUbicacion } from './ParteDiario'
import { ACEPTA, MAX_MB, fmtPeso, permitido, preparar } from '../components/DocumentosObra'

export const TIPOS_CRUCE = { arroyo: 'Arroyo', calle: 'Calle', ruta: 'Ruta', autopista: 'Autopista', ffcc: 'FFCC' }
const ESTADOS = {
  pendiente: { label: 'PENDIENTE', clase: 'a_realizar' },
  completada: { label: 'COMPLETADA', clase: 'activa' },
}
const nombrePerfil = (p) => (p ? p.nombre || p.email : '')
const esPdf = (a) => a.mime === 'application/pdf' || /\.pdf$/i.test(a.path || a.nombre || '')
const telLink = (cel) => `tel:${String(cel || '').replace(/[^\d+]/g, '')}`
const fechaHora = (t) => (t ? new Date(t).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '')

/** Aviso por mail a los administradores. Si falla, la visita igual queda completada. */
async function notificarVisita(visitaId) {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) return
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 15000)
    await fetch('/api/notificar-visita', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ visita_id: visitaId }),
      signal: ctrl.signal,
    })
    clearTimeout(t)
  } catch {
    /* el aviso es secundario */
  }
}

async function subirArchivos(visitaId, tipo, files, onEstado) {
  const fallos = []
  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    onEstado?.(`Subiendo ${i + 1} de ${files.length}: ${file.name}…`)
    try {
      const p = await preparar(file)
      if (p.blob.size > MAX_MB * 1024 * 1024) throw new Error(`pesa más de ${MAX_MB} MB`)
      const ext = (p.nombre.split('.').pop() || 'jpg').toLowerCase()
      const path = `visitas/${visitaId}/${tipo}-${Date.now()}-${i}.${ext}`
      const up = await supabase.storage.from('fotos').upload(path, p.blob, { contentType: p.tipo })
      if (up.error) throw up.error
      const { error } = await supabase
        .from('visita_archivos')
        .insert({ visita_id: visitaId, tipo, path, nombre: p.nombre, mime: p.tipo, tamano: p.blob.size })
      if (error) {
        await supabase.storage.from('fotos').remove([path])
        throw error
      }
    } catch (e) {
      fallos.push(`${file.name} (${e.message})`)
    }
  }
  return fallos
}

export default function Visitas() {
  const { puedeEditar, userId } = usePermisos()
  const visitas = useRows('visitas_obra', { order: 'created_at', ascending: false })
  const [perfiles, setPerfiles] = useState([])
  const [modo, setModo] = useState(() => {
    const id = new URLSearchParams(window.location.search).get('visita')
    return id ? { tipo: 'ver', id: Number(id) } : { tipo: 'lista' }
  })
  const [filtro, setFiltro] = useState('')
  const [buscar, setBuscar] = useState('')

  useEffect(() => {
    supabase
      .from('perfiles')
      .select('id,email,nombre,rol')
      .order('nombre')
      .then(({ data }) => setPerfiles(data || []))
  }, [])
  useEffect(() => {
    if (modo.tipo !== 'ver' && window.location.search.includes('visita='))
      window.history.replaceState(null, '', window.location.pathname)
  }, [modo])

  const perfil = (id) => perfiles.find((p) => p.id === id)
  const volver = () => {
    setModo({ tipo: 'lista' })
    visitas.reload()
    window.dispatchEvent(new Event('visitas-cambiaron'))
    window.scrollTo(0, 0)
  }

  if (modo.tipo === 'nueva') return <NuevaVisita perfiles={perfiles} onListo={volver} />
  if (modo.tipo === 'ver') return <VerVisita id={modo.id} perfil={perfil} onVolver={volver} />

  const n = (e) => visitas.rows.filter((v) => v.estado === e).length
  const lista = visitas.rows.filter((v) => {
    if (filtro && v.estado !== filtro) return false
    const t = buscar.trim().toLowerCase()
    if (!t) return true
    return [v.numero, v.cliente, v.contacto_cliente, v.contacto_celular, nombrePerfil(perfil(v.supervisor_id))].some((x) => (x || '').toLowerCase().includes(t))
  })

  function exportar() {
    exportarExcel(`Visitas_de_obra_${hoy()}.xlsx`, {
      'Visitas de obra': lista.map((v) => ({
        'N° de obra': v.numero,
        Cliente: v.cliente || '',
        'Persona de contacto': v.contacto_cliente || '',
        'Número de contacto': v.contacto_celular || '',
        Supervisor: nombrePerfil(perfil(v.supervisor_id)),
        Estado: ESTADOS[v.estado]?.label || v.estado,
        'Creada el': fmtFecha(String(v.created_at || '').slice(0, 10)),
        'Tipo de cruce': TIPOS_CRUCE[v.tipo_cruce] || '',
        'Largo (m)': v.largo_m ?? '',
        'Disposición de caños': textoCanos(v.configuracion_canos),
        'Google Maps': v.maps_url || '',
        Observaciones: v.observaciones || '',
        'Completada el': v.completada_at ? fechaHora(v.completada_at) : '',
        'Completada por': v.completada_nombre || '',
      })),
    })
  }

  return (
    <section className="card">
      <div className="card-head">
        <h3>Visitas de obra</h3>
        <div className="acciones">
          <button className="btn ghost" onClick={exportar} disabled={!lista.length}>
            ⬇ Excel
          </button>
          {puedeEditar && (
            <button className="btn primary" onClick={() => setModo({ tipo: 'nueva' })}>
              + Nueva visita
            </button>
          )}
        </div>
      </div>
      {!puedeEditar && (
        <p className="muted small">Acá ves las visitas que te asignaron. Abrí las pendientes para cargar las fotos de los pozos y los datos del cruce.</p>
      )}
      <div className="filtros">
        <label>
          <span>Estado</span>
          <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="">Todas ({visitas.rows.length})</option>
            <option value="pendiente">Pendientes ({n('pendiente')})</option>
            <option value="completada">Completadas ({n('completada')})</option>
          </select>
        </label>
        <label>
          <span>Buscar</span>
          <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="N°, cliente, contacto, supervisor…" />
        </label>
      </div>
      {visitas.error && <p className="error">{visitas.error}</p>}
      {visitas.loading ? (
        <p className="muted">Cargando…</p>
      ) : !lista.length ? (
        <p className="muted">{visitas.rows.length ? 'No hay visitas con ese filtro.' : 'Todavía no hay visitas de obra.'}</p>
      ) : (
        <div className="table-wrap">
          <table className="tabla-visitas">
            <thead>
              <tr>
                <th>N° obra</th>
                <th>Cliente</th>
                <th>Persona de contacto</th>
                <th>Número de contacto</th>
                <th>Supervisor</th>
                <th>Cruce</th>
                <th>Creada</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((v) => {
                const mia = v.supervisor_id === userId && v.estado === 'pendiente'
                return (
                  <tr key={v.id} className={mia ? 'fila-mia' : ''}>
                    <td data-label="N° obra">
                      <div className="obra-num">
                        <strong>{v.numero}</strong>
                        <span className={`cartel-obra ${ESTADOS[v.estado]?.clase}`}>{ESTADOS[v.estado]?.label}</span>
                      </div>
                    </td>
                    <td data-label="Cliente">{v.cliente || '—'}</td>
                    <td data-label="Persona de contacto">{v.contacto_cliente || <span className="muted">—</span>}</td>
                    <td data-label="Número de contacto">
                      {v.contacto_celular ? (
                        <a className="link-maps" href={telLink(v.contacto_celular)}>
                          {v.contacto_celular}
                        </a>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td data-label="Supervisor">{nombrePerfil(perfil(v.supervisor_id)) || <span className="muted">Sin asignar</span>}</td>
                    <td data-label="Cruce">
                      {v.estado === 'completada' ? (
                        <>
                          {TIPOS_CRUCE[v.tipo_cruce]}
                          {v.largo_m != null && <div className="muted small">{Number(v.largo_m).toLocaleString('es-AR')} m</div>}
                        </>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td data-label="Creada">
                      {fmtFecha(String(v.created_at || '').slice(0, 10))}
                      {v.completada_at && <div className="muted small">Completada {fmtFecha(String(v.completada_at).slice(0, 10))}</div>}
                    </td>
                    <td className="acciones">
                      <button className={`btn small ${mia ? 'primary' : ''}`} onClick={() => setModo({ tipo: 'ver', id: v.id })}>
                        {mia ? 'Completar' : 'Abrir'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

/* ---------------------------------------------------------------- Selector de archivos */

function ElegirArchivos({ titulo, files, onChange, soloFotos, ayuda, obligatorio }) {
  const previews = useMemo(
    () => files.map((f) => (f.type.startsWith('image/') && !/hei[cf]/i.test(f.type) ? URL.createObjectURL(f) : null)),
    [files],
  )
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)), [previews])
  const agregar = (lista) => {
    const malos = lista.filter((f) => !permitido(f))
    if (malos.length) window.alert(`Solo se aceptan PDF, JPG, PNG o HEIC. No se agregó: ${malos.map((f) => f.name).join(', ')}`)
    onChange([...files, ...lista.filter(permitido)])
  }
  return (
    <div className={`foto-box ${obligatorio && !files.length ? 'falta' : ''}`}>
      <div className="foto-head">
        <strong>
          {titulo}
          {obligatorio && ' *'}
        </strong>
        <div className="foto-botones">
          {soloFotos && (
            <label className="btn small primary">
              📷 Sacar foto
              <input
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(e) => {
                  agregar(Array.from(e.target.files || []))
                  e.target.value = ''
                }}
              />
            </label>
          )}
          <label className={`btn small ${soloFotos ? 'ghost' : ''}`}>
            {soloFotos ? '🖼 Elegir de la galería' : '+ Elegir archivos'}
            <input
              type="file"
              accept={soloFotos ? 'image/*,.heic,.heif' : ACEPTA}
              multiple
              hidden
              onChange={(e) => {
                agregar(Array.from(e.target.files || []))
                e.target.value = ''
              }}
            />
          </label>
        </div>
      </div>
      {!files.length ? (
        <p className="muted small">{ayuda}</p>
      ) : (
        <div className="thumbs">
          {files.map((f, i) => (
            <div key={i} className="thumb" title={`${f.name} · ${fmtPeso(f.size)}`}>
              {previews[i] ? <img src={previews[i]} alt="" /> : <span className="thumb-pdf">{/pdf/i.test(f.name) ? 'PDF' : 'FOTO'}</span>}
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

/* ---------------------------------------------------------------- Nueva visita (administradores) */

function NuevaVisita({ perfiles, onListo }) {
  const clientes = useRows('clientes', { order: 'nombre' })
  const supervisores = perfiles.filter((p) => p.rol === 'supervisor')
  const [f, setF] = useState({ numero: '', cliente: '', contacto_cliente: '', contacto_celular: '', supervisor_id: '' })
  const [autollenado, setAutollenado] = useState(null) // contacto traído de la base de clientes

  // Al elegir un cliente que ya tiene contacto guardado, se completan contacto y celular (si no se escribieron a mano)
  function elegirCliente(valor) {
    const c = clientes.rows.find((x) => x.clave && x.clave === claveCliente(valor))
    const aMano =
      (f.contacto_cliente || f.contacto_celular) &&
      !(autollenado && f.contacto_cliente === autollenado.contacto && f.contacto_celular === autollenado.celular)
    if (aMano) return set('cliente', valor)
    if (c && (c.contacto || c.celular)) {
      setAutollenado({ contacto: c.contacto || '', celular: c.celular || '' })
      return setF((x) => ({ ...x, cliente: valor, contacto_cliente: c.contacto || '', contacto_celular: c.celular || '' }))
    }
    if (autollenado) {
      setAutollenado(null)
      return setF((x) => ({ ...x, cliente: valor, contacto_cliente: '', contacto_celular: '' }))
    }
    set('cliente', valor)
  }

  const [proyecto, setProyecto] = useState([])
  const [estado, setEstado] = useState(null)
  const [msg, setMsg] = useState(null)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))

  async function guardar(e) {
    e.preventDefault()
    setMsg(null)
    if (!f.numero.trim()) return setMsg('Falta el N° de obra.')
    if (!f.cliente.trim()) return setMsg('Falta el cliente.')
    if (!f.supervisor_id) return setMsg('Asigná la visita a un supervisor.')
    if (!proyecto.length) return setMsg('Subí el proyecto (PDF o JPG).')
    setEstado('Guardando…')
    const { data: v, error } = await supabase
      .from('visitas_obra')
      .insert({
        numero: f.numero.trim(),
        cliente: f.cliente.trim(),
        contacto_cliente: f.contacto_cliente.trim() || null,
        contacto_celular: f.contacto_celular.trim() || null,
        supervisor_id: f.supervisor_id,
      })
      .select()
      .single()
    if (error) {
      setEstado(null)
      return setMsg(error.message)
    }
    const fallos = await subirArchivos(v.id, 'proyecto', proyecto, setEstado)
    setEstado(null)
    if (fallos.length) window.alert(`La visita se creó, pero no se pudieron subir: ${fallos.join(', ')}. Podés agregarlos desde la visita.`)
    onListo()
  }

  return (
    <form className="card" onSubmit={guardar}>
      <div className="card-head">
        <h3>Nueva visita de obra</h3>
        <button type="button" className="btn ghost" onClick={onListo}>
          ← Volver
        </button>
      </div>
      <div className="form-grid">
        <label>
          <span>N° de obra *</span>
          <input required value={f.numero} onChange={(e) => set('numero', e.target.value)} autoFocus />
        </label>
        <label>
          <span>Cliente *</span>
          <ClienteInput valor={f.cliente} clientes={clientes.rows} onChange={elegirCliente} />
        </label>
        <div className="contacto-fila">
          <label>
            <span>Persona de contacto</span>
            <input value={f.contacto_cliente} onChange={(e) => set('contacto_cliente', e.target.value)} placeholder="Nombre y apellido" />
          </label>
          <label>
            <span>Número de contacto</span>
            <input
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={f.contacto_celular}
              onChange={(e) => set('contacto_celular', e.target.value)}
              placeholder="11 5555-0101"
            />
          </label>
          {autollenado && <small className="muted contacto-guardado">Contacto guardado del cliente. Si cambió, escribí el nuevo.</small>}
        </div>
        <label>
          <span>Supervisor *</span>
          <select required value={f.supervisor_id} onChange={(e) => set('supervisor_id', e.target.value)}>
            <option value="">— Elegir —</option>
            {supervisores.map((p) => (
              <option key={p.id} value={p.id}>
                {nombrePerfil(p)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!supervisores.length && (
        <p className="aviso">Todavía no hay usuarios con rol Supervisor. Asignalo en Administración → Usuarios.</p>
      )}
      <div className="fotos-grid una">
        <ElegirArchivos
          titulo="Proyecto"
          files={proyecto}
          onChange={setProyecto}
          obligatorio
          ayuda={`PDF, JPG, PNG o HEIC · hasta ${MAX_MB} MB cada uno · se pueden subir varios`}
        />
      </div>
      {msg && <p className="error">{msg}</p>}
      {estado && <p className="muted small">{estado}</p>}
      <div className="form-actions">
        <button className="btn primary big" disabled={!!estado}>
          {estado ? 'Guardando…' : 'Crear visita y asignar'}
        </button>
      </div>
    </form>
  )
}

/* ---------------------------------------------------------------- Ver / completar */

function VerVisita({ id, perfil, onVolver }) {
  const { puedeEditar, userId } = usePermisos()
  const [v, setV] = useState(null)
  const [archivos, setArchivos] = useState([])
  const [version, setVersion] = useState(0)
  const [error, setError] = useState(null)
  const [verFoto, setVerFoto] = useState(null)
  const [nuevosProyecto, setNuevosProyecto] = useState([])
  const [ocupado, setOcupado] = useState(null)

  useEffect(() => {
    ;(async () => {
      const [r, a] = await Promise.all([
        supabase.from('visitas_obra').select('*').eq('id', id).maybeSingle(),
        supabase.from('visita_archivos').select('*').eq('visita_id', id).order('created_at'),
      ])
      if (r.error) return setError(r.error.message)
      if (!r.data) return setError('No encontramos esta visita o no tenés permiso para verla.')
      const lista = a.data || []
      if (lista.length) {
        const { data: firmadas } = await supabase.storage.from('fotos').createSignedUrls(
          lista.map((x) => x.path),
          3600,
        )
        lista.forEach((x, i) => (x.url = firmadas?.[i]?.signedUrl))
      }
      setV(r.data)
      setArchivos(lista)
    })()
  }, [id, version])

  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && setVerFoto(null)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])

  if (error)
    return (
      <section className="card">
        <p className="error">{error}</p>
        <button className="btn" onClick={onVolver}>
          ← Volver
        </button>
      </section>
    )
  if (!v) return <p className="muted">Cargando…</p>

  const recargar = () => setVersion((x) => x + 1)
  const esSupervisor = v.supervisor_id === userId
  const puedeCompletar = v.estado === 'pendiente' && (esSupervisor || puedeEditar)
  const de = (t) => archivos.filter((a) => a.tipo === t)

  async function borrarArchivo(a) {
    if (!window.confirm(`¿Borrar "${a.nombre || 'este archivo'}"?`)) return
    const { error } = await supabase.from('visita_archivos').delete().eq('id', a.id)
    if (error) return window.alert(error.message)
    await supabase.storage.from('fotos').remove([a.path])
    recargar()
  }

  async function subirProyecto() {
    setOcupado('Subiendo…')
    const fallos = await subirArchivos(v.id, 'proyecto', nuevosProyecto, setOcupado)
    setOcupado(null)
    setNuevosProyecto([])
    if (fallos.length) window.alert(`No se pudieron subir: ${fallos.join(', ')}`)
    recargar()
  }

  async function reabrir() {
    if (!window.confirm('¿Reabrir la visita? El supervisor va a poder modificar las fotos y los datos y volver a enviarla.')) return
    const { error } = await supabase.from('visitas_obra').update({ estado: 'pendiente' }).eq('id', v.id)
    if (error) return window.alert(error.message)
    recargar()
  }

  async function borrarVisita() {
    if (!window.confirm(`¿Borrar la visita de la obra N° ${v.numero} con todos sus archivos? No se puede deshacer.`)) return
    const paths = archivos.map((a) => a.path)
    for (let i = 0; i < paths.length; i += 100) await supabase.storage.from('fotos').remove(paths.slice(i, i + 100))
    const { error } = await supabase.from('visitas_obra').delete().eq('id', v.id)
    if (error) return window.alert(error.message)
    onVolver()
  }

  return (
    <>
      <section className="card">
        <div className="card-head">
          <div>
            <div className="modal-sub">Visita de obra</div>
            <h3 className="visita-titulo">
              N° {v.numero} <span className={`cartel-obra ${ESTADOS[v.estado]?.clase}`}>{ESTADOS[v.estado]?.label}</span>
            </h3>
          </div>
          <div className="acciones">
            {puedeEditar && v.estado === 'completada' && (
              <button className="btn ghost" onClick={reabrir}>
                Reabrir
              </button>
            )}
            {puedeEditar && (
              <button className="btn ghost danger" onClick={borrarVisita}>
                Borrar
              </button>
            )}
            <button className="btn ghost" onClick={onVolver}>
              ← Volver
            </button>
          </div>
        </div>
        <dl className="datos-visita">
          <div>
            <dt>Cliente</dt>
            <dd>{v.cliente || '—'}</dd>
          </div>
          <div>
            <dt>Persona de contacto</dt>
            <dd>{v.contacto_cliente || '—'}</dd>
          </div>
          <div>
            <dt>Número de contacto</dt>
            <dd>
              {v.contacto_celular ? (
                <a className="link-maps" href={telLink(v.contacto_celular)}>
                  📞 {v.contacto_celular}
                </a>
              ) : (
                '—'
              )}
            </dd>
          </div>
          <div>
            <dt>Supervisor</dt>
            <dd>{nombrePerfil(perfil(v.supervisor_id)) || '—'}</dd>
          </div>
          <div>
            <dt>Creada</dt>
            <dd>{fechaHora(v.created_at)}</dd>
          </div>
          {v.estado === 'completada' && (
            <>
              <div>
                <dt>Tipo de cruce</dt>
                <dd>{TIPOS_CRUCE[v.tipo_cruce] || '—'}</dd>
              </div>
              <div>
                <dt>Largo</dt>
                <dd>{v.largo_m != null ? `${Number(v.largo_m).toLocaleString('es-AR')} m` : '—'}</dd>
              </div>
              <div>
                <dt>Disposición de caños</dt>
                <dd>{textoCanos(v.configuracion_canos) || '—'}</dd>
              </div>
              <div>
                <dt>Ubicación</dt>
                <dd>
                  {v.maps_url ? (
                    <a className="link-maps" href={v.maps_url} target="_blank" rel="noreferrer">
                      📍 Ver en Google Maps
                    </a>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              {v.observaciones && (
                <div className="full">
                  <dt>Observaciones</dt>
                  <dd>{v.observaciones}</dd>
                </div>
              )}
              <div>
                <dt>Completada</dt>
                <dd>
                  {fechaHora(v.completada_at)} · {v.completada_nombre}
                </dd>
              </div>
            </>
          )}
        </dl>

        <h4>Proyecto ({de('proyecto').length})</h4>
        <Archivos lista={de('proyecto')} onVer={setVerFoto} onBorrar={puedeEditar ? borrarArchivo : null} />
        {puedeEditar && (
          <div className="fotos-grid una">
            <ElegirArchivos titulo="Agregar archivos al proyecto" files={nuevosProyecto} onChange={setNuevosProyecto} ayuda="PDF, JPG, PNG o HEIC" />
            {nuevosProyecto.length > 0 && (
              <button className="btn primary" disabled={!!ocupado} onClick={subirProyecto}>
                {ocupado || `Subir ${nuevosProyecto.length} archivo${nuevosProyecto.length > 1 ? 's' : ''}`}
              </button>
            )}
          </div>
        )}

        {v.estado === 'completada' && (
          <>
            <h4>Pozo de ataque ({de('pozo_ataque').length})</h4>
            <Archivos lista={de('pozo_ataque')} onVer={setVerFoto} />
            <h4>Pozo de salida ({de('pozo_salida').length})</h4>
            <Archivos lista={de('pozo_salida')} onVer={setVerFoto} />
          </>
        )}
      </section>

      {puedeCompletar ? (
        <Completar visita={v} existentes={archivos} onVer={setVerFoto} onBorrar={borrarArchivo} onCambio={recargar} esSupervisor={esSupervisor} />
      ) : (
        v.estado === 'pendiente' && (
          <section className="card">
            <p className="muted">Esperando que el supervisor asignado cargue las fotos de los pozos y los datos del cruce.</p>
          </section>
        )
      )}

      {verFoto && (
        <div className="visor" onClick={() => setVerFoto(null)}>
          <img src={verFoto.url} alt={verFoto.nombre || ''} />
          <div className="visor-pie">{verFoto.nombre} · tocá para cerrar</div>
        </div>
      )}
    </>
  )
}

function Archivos({ lista, onVer, onBorrar }) {
  if (!lista.length) return <p className="muted small">Sin archivos.</p>
  return (
    <div className="thumbs big">
      {lista.map((a) => (
        <div key={a.id} className="thumb">
          {esPdf(a) ? (
            <a href={a.url} target="_blank" rel="noreferrer" title={a.nombre}>
              <span className="thumb-pdf">PDF</span>
            </a>
          ) : (
            <button type="button" className="thumb-btn" onClick={() => onVer(a)} title={a.nombre}>
              <img src={a.url} alt={a.nombre || ''} loading="lazy" />
            </button>
          )}
          {onBorrar && (
            <button type="button" onClick={() => onBorrar(a)} title="Borrar">
              ×
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

function Completar({ visita, existentes, onVer, onBorrar, onCambio, esSupervisor }) {
  const [ataque, setAtaque] = useState([])
  const [salida, setSalida] = useState([])
  const [f, setF] = useState(() => ({
    tipo_cruce: visita.tipo_cruce || '',
    largo_m: visita.largo_m ?? '',
    configuracion_canos: Array.isArray(visita.configuracion_canos) && visita.configuracion_canos.length ? visita.configuracion_canos : [{ cantidad: 1, material: '' }],
    maps_url: visita.maps_url || '',
    observaciones: visita.observaciones || '',
  }))
  const [gps, setGps] = useState(null)
  const [estado, setEstado] = useState(null)
  const [msg, setMsg] = useState(null)
  const set = (k, val) => setF((x) => ({ ...x, [k]: val }))
  const yaAtaque = existentes.filter((a) => a.tipo === 'pozo_ataque')
  const yaSalida = existentes.filter((a) => a.tipo === 'pozo_salida')

  async function usarUbicacion() {
    setGps('Buscando ubicación…')
    try {
      const p = await pedirUbicacion()
      set('maps_url', `https://www.google.com/maps?q=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`)
      setGps(`Ubicación tomada (±${p.precision} m)`)
    } catch (e) {
      setGps(e.message)
    }
  }

  async function enviar(e) {
    e.preventDefault()
    setMsg(null)
    if (!yaAtaque.length && !ataque.length) return setMsg('Falta la foto del pozo de ataque.')
    if (!yaSalida.length && !salida.length) return setMsg('Falta la foto del pozo de salida.')
    if (!f.tipo_cruce) return setMsg('Elegí el tipo de cruce.')
    const largo = Number(String(f.largo_m).replace(',', '.'))
    if (!(largo > 0)) return setMsg('Cargá el largo en metros.')
    const canos = f.configuracion_canos.filter((c) => c.material || c.cantidad)
    if (!canos.length || canos.some((c) => !c.material || !(Number(c.cantidad) > 0)))
      return setMsg('Completá la disposición de caños: cantidad y diámetro de cada fila.')
    const maps = linkMaps(f.maps_url)
    if (!maps) return setMsg('Pegá un link de Google Maps válido (o tocá "Usar mi ubicación").')

    setEstado('Subiendo fotos…')
    const fallos = [
      ...(await subirArchivos(visita.id, 'pozo_ataque', ataque, setEstado)),
      ...(await subirArchivos(visita.id, 'pozo_salida', salida, setEstado)),
    ]
    setAtaque([])
    setSalida([])
    if (fallos.length) {
      setEstado(null)
      onCambio()
      return setMsg(`No se pudieron subir: ${fallos.join(', ')}. Revisá la conexión y volvé a intentar.`)
    }
    setEstado('Guardando…')
    const { error } = await supabase.rpc('completar_visita', {
      p_visita: visita.id,
      p_tipo_cruce: f.tipo_cruce,
      p_largo: largo,
      p_canos: canos.map((c) => ({ material: c.material, cantidad: Number(c.cantidad) })),
      p_maps: maps,
      p_observaciones: f.observaciones,
    })
    if (error) {
      setEstado(null)
      onCambio()
      return setMsg(error.message)
    }
    setEstado('Avisando a los administradores…')
    await notificarVisita(visita.id)
    setEstado(null)
    window.dispatchEvent(new Event('visitas-cambiaron'))
    onCambio()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <form className="card" onSubmit={enviar}>
      <div className="card-head">
        <h3>{esSupervisor ? 'Completar la visita' : 'Completar la visita (como administrador)'}</h3>
      </div>

      <h4>Fotos de los pozos</h4>
      <div className="fotos-grid dos">
        <div>
          <ElegirArchivos titulo="Pozo de ataque" files={ataque} onChange={setAtaque} soloFotos obligatorio={!yaAtaque.length} ayuda="Sacala o elegila de la galería" />
          {yaAtaque.length > 0 && <Archivos lista={yaAtaque} onVer={onVer} onBorrar={onBorrar} />}
        </div>
        <div>
          <ElegirArchivos titulo="Pozo de salida" files={salida} onChange={setSalida} soloFotos obligatorio={!yaSalida.length} ayuda="Sacala o elegila de la galería" />
          {yaSalida.length > 0 && <Archivos lista={yaSalida} onVer={onVer} onBorrar={onBorrar} />}
        </div>
      </div>

      <h4>Datos del cruce</h4>
      <div className="campo">
        <span className="lbl">Tipo de cruce *</span>
        <div className="pills-elegir">
          {Object.entries(TIPOS_CRUCE).map(([k, l]) => (
            <button type="button" key={k} className={f.tipo_cruce === k ? 'active' : ''} onClick={() => set('tipo_cruce', k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="form-grid">
        <label>
          <span>Largo (metros) *</span>
          <span className="input-unidad">
            <input type="number" min="0" step="0.1" inputMode="decimal" value={f.largo_m} onChange={(e) => set('largo_m', e.target.value)} />
            <em>m</em>
          </span>
        </label>
      </div>

      <div className="config-canos">
        <span className="lbl">Disposición de caños *</span>
        {f.configuracion_canos.map((c, i) => (
          <div key={i} className="fila-cano">
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              aria-label="Cantidad"
              value={c.cantidad}
              onChange={(e) => set('configuracion_canos', f.configuracion_canos.map((x, j) => (j === i ? { ...x, cantidad: e.target.value } : x)))}
            />
            <span className="por">×</span>
            <select
              aria-label="Diámetro"
              value={c.material}
              onChange={(e) => set('configuracion_canos', f.configuracion_canos.map((x, j) => (j === i ? { ...x, material: e.target.value } : x)))}
            >
              <option value="">— Diámetro —</option>
              {MATERIALES.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <button
              type="button"
              className="btn small ghost"
              title="Quitar"
              disabled={f.configuracion_canos.length === 1}
              onClick={() => set('configuracion_canos', f.configuracion_canos.filter((_, j) => j !== i))}
            >
              ×
            </button>
          </div>
        ))}
        <button type="button" className="btn small ghost" onClick={() => set('configuracion_canos', [...f.configuracion_canos, { cantidad: 1, material: '' }])}>
          + Agregar caño
        </button>
      </div>

      <div className="form-grid">
        <label className="full">
          <span>Ubicación (link de Google Maps) *</span>
          <input
            value={f.maps_url}
            onChange={(e) => set('maps_url', e.target.value)}
            placeholder="Pegá el link de “Compartir” de Google Maps"
            inputMode="url"
          />
        </label>
      </div>
      <div className="gps-fila">
        <button type="button" className="btn small" onClick={usarUbicacion}>
          📍 Usar mi ubicación actual
        </button>
        {gps && <span className="muted small">{gps}</span>}
        {linkMaps(f.maps_url) && (
          <a className="link-maps small" href={linkMaps(f.maps_url)} target="_blank" rel="noreferrer">
            Probar el link
          </a>
        )}
      </div>
      <div className="form-grid">
        <label className="full">
          <span>Observaciones (opcional)</span>
          <textarea rows={2} value={f.observaciones} onChange={(e) => set('observaciones', e.target.value)} />
        </label>
      </div>

      {msg && <p className="error">{msg}</p>}
      {estado && <p className="muted small">{estado}</p>}
      <div className="form-actions sticky">
        <button className="btn primary big" disabled={!!estado}>
          {estado || 'Enviar visita completada'}
        </button>
      </div>
    </form>
  )
}
