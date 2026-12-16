import { useEffect, useState } from 'react'
import { traducirError } from '../components/CrudTable'
import DocumentosObra from '../components/DocumentosObra'
import { supabase } from '../supabase'
import { usePermisos } from '../permisos'
import { DIAS_LIMPIEZA, exportarExcel, fechaLimpieza, fmtFecha, hoy, useRows } from '../util'

const vacia = () => ({ numero: '', ubicacion: '', cliente: '', centro_costo_id: '', supervisor_id: '', fecha: hoy() })
const nombrePerfil = (p) => (p ? p.nombre || p.email : '')

export default function Obras() {
  const { puedeEditar, esSupervisor, userId } = usePermisos()
  const obras = useRows('obras', { order: 'fecha', ascending: false })
  const centros = useRows('centros_costo', { order: 'codigo' })
  const [perfiles, setPerfiles] = useState([])
  const [pendientes, setPendientes] = useState([])
  const [estado, setEstado] = useState('activas')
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
    .filter((o) => (estado === 'activas' ? o.activa !== false : estado === 'finalizadas' ? o.activa === false : true))
    .filter((o) => !soloMias || o.supervisor_id === userId)
    .filter(
      (o) =>
        !t ||
        [o.numero, o.ubicacion, o.cliente, o.nombre, centro(o.centro_costo_id)?.codigo].some((x) =>
          String(x || '').toLowerCase().includes(t),
        ),
    )

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  async function guardar(e) {
    e.preventDefault()
    setMsg(null)
    if (!form.numero.trim() || !form.ubicacion.trim() || !form.centro_costo_id)
      return setMsg('Completá número de obra, ubicación y centro de costo.')
    setGuardando(true)
    const fila = {
      numero: form.numero.trim(),
      ubicacion: form.ubicacion.trim(),
      cliente: form.cliente?.trim() || null,
      centro_costo_id: Number(form.centro_costo_id),
      supervisor_id: form.supervisor_id || null,
      fecha: form.fecha || null,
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
  }

  async function cambiarActiva(o) {
    const finalizar = o.activa !== false
    if (
      finalizar &&
      !window.confirm(
        `¿Finalizar la obra N° ${o.numero || o.nombre}?\n\nYa no va a aparecer para cargar partes. En ${DIAS_LIMPIEZA} días se borran solos su documentación y las fotos de sus partes (se conserva la foto del frente de trabajo). Si la reabrís antes, no se borra nada.`,
      )
    )
      return
    const { error } = await supabase.from('obras').update({ activa: !finalizar }).eq('id', o.id)
    if (error) return setMsg(traducirError(error))
    if (finalizar) {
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
        Inicio: fmtFecha(o.fecha),
        Estado: o.activa === false ? 'Finalizada' : 'Activa',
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
              <span>Cliente</span>
              <input value={form.cliente || ''} onChange={(e) => set('cliente', e.target.value)} />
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
            <label>
              <span>Fecha de inicio</span>
              <input type="date" value={form.fecha || ''} onChange={(e) => set('fecha', e.target.value)} />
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
            <option value="activas">Activas</option>
            <option value="finalizadas">Finalizadas</option>
            <option value="todas">Todas</option>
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
        <p className="muted">{soloMias ? 'No tenés obras asignadas.' : 'No hay obras.'}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>N° obra</th>
                <th>Ubicación</th>
                <th>Cliente</th>
                <th>Centro de costo</th>
                <th>Supervisor</th>
                <th>Por confirmar</th>
                <th>Estado</th>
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
                      <strong>{o.numero || '—'}</strong>
                    </td>
                    <td data-label="Ubicación">{o.ubicacion || o.nombre || '—'}</td>
                    <td data-label="Cliente">{o.cliente || '—'}</td>
                    <td data-label="Centro de costo">{centro(o.centro_costo_id)?.codigo || '—'}</td>
                    <td data-label="Supervisor">{sup ? nombrePerfil(sup) : <span className="muted">Sin asignar</span>}</td>
                    <td data-label="Por confirmar">{n ? <span className="pill pend">{n}</span> : '—'}</td>
                    <td data-label="Estado">
                      <span className={`pill ${o.activa === false ? 'gris' : 'ingreso'}`}>{o.activa === false ? 'Finalizada' : 'Activa'}</span>
                      {o.activa === false && o.finalizada_at && (
                        <div className="muted small limpieza-nota">
                          {o.documentacion_eliminada_at ? 'Archivos borrados' : `Archivos se borran el ${fechaLimpieza(o)}`}
                        </div>
                      )}
                    </td>
                    <td data-label="Documentación">
                      <button className="btn small btn-docs" onClick={() => setDocsDe(o)}>
                        📁 {cantDocs(o.id) ? `${cantDocs(o.id)} archivo${cantDocs(o.id) > 1 ? 's' : ''}` : puedeEditar ? 'Cargar' : 'Ver'}
                      </button>
                    </td>
                    {puedeEditar && (
                      <td className="acciones">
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
                            })
                            window.scrollTo({ top: 0, behavior: 'smooth' })
                          }}
                        >
                          Editar
                        </button>
                        <button className="btn small ghost" onClick={() => cambiarActiva(o)}>
                          {o.activa === false ? 'Reabrir' : 'Finalizar'}
                        </button>
                        <button className="btn small danger" onClick={() => borrar(o)}>
                          Borrar
                        </button>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {docsDe && <DocumentosObra obra={docsDe} onClose={() => setDocsDe(null)} onCambio={cargarDocs} />}
    </section>
  )
}
