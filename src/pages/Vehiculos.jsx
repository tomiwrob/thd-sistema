import { useEffect, useState } from 'react'
import { traducirError } from '../components/CrudTable'
import { supabase } from '../supabase'
import { usePermisos } from '../permisos'
import { ESTADOS, ITEMS, SECCIONES_CL, fallasNN, novedades, respuestasIniciales } from '../checklist'
import { exportarExcel, fmtFecha, hoy, nombreCompleto, useRows } from '../util'
import { descargarPlanillaChecklist } from '../planillaChecklist'

const ahora = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
const inicioMes = () => hoy().slice(0, 8) + '01'
const fmtKm = (n) => (n === null || n === undefined || n === '' ? '—' : Number(n).toLocaleString('es-AR'))

export default function Vehiculos({ usuario }) {
  const [modo, setModo] = useState({ tipo: 'lista' })
  const datos = {
    vehiculos: useRows('vehiculos', { order: 'patente' }),
    personal: useRows('personal', { order: 'apellido' }),
    equipos: useRows('equipos', { order: 'nombre' }),
  }
  const volver = () => setModo({ tipo: 'lista' })

  if (modo.tipo === 'nuevo') return <FormChecklist datos={datos} usuario={usuario} onListo={volver} />
  if (modo.tipo === 'editar') return <FormChecklist datos={datos} usuario={usuario} inicial={modo.cl} onListo={volver} />
  if (modo.tipo === 'ver')
    return <VerChecklist id={modo.id} datos={datos} onVolver={volver} onEditar={(cl) => setModo({ tipo: 'editar', cl })} />
  return (
    <ListaChecklists
      datos={datos}
      onNuevo={() => setModo({ tipo: 'nuevo' })}
      onVer={(id) => setModo({ tipo: 'ver', id })}
      onEditar={(cl) => setModo({ tipo: 'editar', cl })}
    />
  )
}

/* ---------------------------------------------------------------- Lista */

function ListaChecklists({ datos, onNuevo, onVer, onEditar }) {
  const { esGestorChecklist } = usePermisos()
  const [desde, setDesde] = useState(inicioMes())
  const [hasta, setHasta] = useState(hoy())
  const [buscar, setBuscar] = useState('')
  const [rows, setRows] = useState([])
  const [cargando, setCargando] = useState(true)
  const [msg, setMsg] = useState(null)
  const equipo = (id) => datos.equipos.rows.find((e) => e.id === id)

  async function cargar() {
    setCargando(true)
    let q = supabase.from('checklists_vehiculos').select('*').gte('fecha', desde).lte('fecha', hasta)
    if (buscar.trim()) q = q.ilike('patente', `%${buscar.trim()}%`)
    const { data, error } = await q.order('fecha', { ascending: false }).order('id', { ascending: false })
    if (error) setMsg(error.message)
    setRows(data || [])
    setCargando(false)
  }

  useEffect(() => {
    cargar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desde, hasta, buscar])

  async function borrar(cl) {
    if (!window.confirm(`¿Eliminar el check list de ${cl.patente || 'este vehículo'} del ${fmtFecha(cl.fecha)}?`)) return
    const { error } = await supabase.from('checklists_vehiculos').delete().eq('id', cl.id)
    if (error) return setMsg(traducirError(error))
    cargar()
  }

  function exportar() {
    const base = (c) => ({
      Fecha: fmtFecha(c.fecha),
      Hora: (c.hora || '').slice(0, 5),
      'Tipo de vehículo': c.tipo || '',
      Patente: c.patente || '',
      Marca: c.marca || '',
      Conductor: c.conductor || '',
      Equipo: equipo(c.equipo_id)?.nombre || '',
    })
    const hoja1 = rows.map((c) => ({
      ...base(c),
      'Vencimiento VTV': fmtFecha(c.vtv),
      'Km inicial': c.km_inicial ?? '',
      'Km final': c.km_final ?? '',
      Estado: c.apto ? 'Apto' : 'NO APTO',
      ...Object.fromEntries(ITEMS.map((i) => [`${i.label}${i.nn ? ' (NN)' : ''}`, ESTADOS[c.respuestas?.[i.key]]?.label || ''])),
      'Necesita realizarse': c.necesita_reparacion ? 'Sí' : 'No',
      Motivo: c.motivo || '',
      'Revisado por': c.revisado_por || '',
      'Choques y raspaduras': c.choques || '',
      'Cargado por': c.usuario || '',
    }))
    const hoja2 = rows.flatMap((c) =>
      novedades(c.respuestas).map((i) => ({
        ...base(c),
        Sección: i.seccion,
        Ítem: i.label,
        Estado: ESTADOS[c.respuestas[i.key]].label,
        'No negociable': i.nn ? 'Sí' : 'No',
      })),
    )
    exportarExcel(`Check_list_vehiculos_${desde}_a_${hasta}.xlsx`, { 'Check lists': hoja1, Novedades: hoja2 })
  }

  return (
    <section className="card">
      <div className="card-head">
        <h3>Check list pre uso de camiones y camionetas</h3>
        <div className="row-gap">
          {esGestorChecklist && (
            <button className="btn ghost" onClick={exportar} disabled={!rows.length}>
              ⬇ Excel
            </button>
          )}
          <button className="btn primary" onClick={onNuevo}>
            + Nuevo check list
          </button>
        </div>
      </div>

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
          <span>Patente</span>
          <input type="search" placeholder="Buscar patente…" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        </label>
      </div>
      {msg && <p className="error">{msg}</p>}

      {cargando ? (
        <p className="muted">Cargando…</p>
      ) : rows.length === 0 ? (
        <p className="muted">No hay check lists en estas fechas.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Patente</th>
                <th>Vehículo</th>
                <th>Conductor</th>
                <th>Equipo</th>
                <th>Estado</th>
                <th>Novedades</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const n = novedades(c.respuestas).length
                return (
                  <tr key={c.id} className="clickable" onClick={() => onVer(c.id)}>
                    <td data-label="Fecha">
                      {fmtFecha(c.fecha)} {c.hora && <small className="muted">{c.hora.slice(0, 5)}</small>}
                    </td>
                    <td data-label="Patente">
                      <strong>{c.patente || '—'}</strong>
                    </td>
                    <td data-label="Vehículo">{c.marca || '—'}</td>
                    <td data-label="Conductor">{c.conductor || '—'}</td>
                    <td data-label="Equipo">{equipo(c.equipo_id)?.nombre || '—'}</td>
                    <td data-label="Estado">
                      <span className={`pill ${c.apto ? 'ingreso' : 'egreso'}`}>{c.apto ? 'Apto' : 'No apto'}</span>
                    </td>
                    <td data-label="Novedades">{n ? `${n} ítem${n > 1 ? 's' : ''}` : '—'}</td>
                    <td className="acciones" onClick={(e) => e.stopPropagation()}>
                      <button className="btn small" onClick={() => onVer(c.id)}>
                        Ver
                      </button>
                      {esGestorChecklist && (
                        <>
                          <button
                            className="btn small ghost"
                            title="Descargar en el formato de la planilla R-2024 - 5.3"
                            onClick={() => descargarPlanillaChecklist(c, equipo(c.equipo_id)?.nombre).catch((e) => setMsg(e.message))}
                          >
                            ⬇ Planilla
                          </button>
                          <button className="btn small ghost" onClick={() => onEditar(c)}>
                            Editar
                          </button>
                          <button className="btn small danger" onClick={() => borrar(c)}>
                            Borrar
                          </button>
                        </>
                      )}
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

/* ---------------------------------------------------------------- Formulario */

function FormChecklist({ datos, usuario, inicial, onListo }) {
  const { vehiculos, personal, equipos } = datos
  const editando = Boolean(inicial)
  const [f, setF] = useState(() =>
    inicial
      ? {
          ...inicial,
          hora: (inicial.hora || '').slice(0, 5),
          vehiculo_id: inicial.vehiculo_id ? String(inicial.vehiculo_id) : '',
          conductor_id: inicial.conductor_id ? String(inicial.conductor_id) : '',
          equipo_id: inicial.equipo_id ? String(inicial.equipo_id) : '',
          vtv: inicial.vtv || '',
          km_inicial: inicial.km_inicial ?? '',
          km_final: inicial.km_final ?? '',
          respuestas: { ...respuestasIniciales(), ...(inicial.respuestas || {}) },
        }
      : {
          fecha: hoy(),
          hora: ahora(),
          vehiculo_id: '',
          tipo: '',
          patente: '',
          marca: '',
          vtv: '',
          conductor_id: '',
          conductor: '',
          equipo_id: '',
          km_inicial: '',
          km_final: '',
          respuestas: respuestasIniciales(),
          necesita_reparacion: false,
          motivo: '',
          revisado_por: '',
          choques: '',
        },
  )
  const [afirmo, setAfirmo] = useState(editando)
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState(null)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const responder = (key, v) => setF((x) => ({ ...x, respuestas: { ...x.respuestas, [key]: v } }))

  function elegirVehiculo(id) {
    const v = vehiculos.rows.find((x) => String(x.id) === String(id))
    const ch = v?.chofer_id ? personal.rows.find((p) => p.id === v.chofer_id) : null
    setF((x) => ({
      ...x,
      vehiculo_id: id,
      patente: v?.patente || x.patente,
      marca: v ? [v.marca, v.modelo].filter(Boolean).join(' ') : x.marca,
      equipo_id: v?.equipo_id ? String(v.equipo_id) : x.equipo_id,
      vtv: v?.vtv_vencimiento || x.vtv,
      conductor_id: ch ? String(ch.id) : x.conductor_id,
      conductor: ch ? nombreCompleto(ch) : x.conductor,
    }))
  }

  function elegirConductor(id) {
    const p = personal.rows.find((x) => String(x.id) === String(id))
    setF((x) => ({ ...x, conductor_id: id, conductor: p ? nombreCompleto(p) : '' }))
  }

  const nn = fallasNN(f.respuestas)
  const novs = novedades(f.respuestas)

  async function guardar(e) {
    e.preventDefault()
    setMsg(null)
    if (!f.patente.trim()) return setMsg('Elegí un vehículo o escribí la patente.')
    if (nn.length && !window.confirm(`Hay ${nn.length} punto(s) NO NEGOCIABLE(S) con falla. El vehículo no debe moverse. ¿Guardar igual?`))
      return
    setGuardando(true)
    const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v))
    const fila = {
      fecha: f.fecha,
      hora: f.hora || null,
      vehiculo_id: f.vehiculo_id ? Number(f.vehiculo_id) : null,
      tipo: f.tipo || null,
      patente: f.patente.trim().toUpperCase(),
      marca: f.marca || null,
      vtv: f.vtv || null,
      conductor_id: f.conductor_id ? Number(f.conductor_id) : null,
      conductor: f.conductor || null,
      equipo_id: f.equipo_id ? Number(f.equipo_id) : null,
      km_inicial: num(f.km_inicial),
      km_final: num(f.km_final),
      respuestas: f.respuestas,
      apto: nn.length === 0,
      necesita_reparacion: f.necesita_reparacion,
      motivo: f.motivo || null,
      revisado_por: f.revisado_por || null,
      choques: f.choques || null,
    }
    const { error } = editando
      ? await supabase.from('checklists_vehiculos').update(fila).eq('id', inicial.id)
      : await supabase.from('checklists_vehiculos').insert({ ...fila, usuario })
    setGuardando(false)
    if (error) return setMsg(traducirError(error))
    onListo()
  }

  return (
    <form className="card checklist" onSubmit={guardar}>
      <div className="card-head">
        <h3>{editando ? 'Editar check list' : 'Nuevo check list pre uso'}</h3>
        <button type="button" className="btn ghost" onClick={onListo}>
          ← Volver
        </button>
      </div>

      <h4>Vehículo</h4>
      <div className="form-grid">
        <label>
          <span>Vehículo</span>
          <select value={f.vehiculo_id} onChange={(e) => elegirVehiculo(e.target.value)}>
            <option value="">— Elegir —</option>
            {vehiculos.rows.map((v) => (
              <option key={v.id} value={v.id}>
                {v.patente || 'Sin patente'} · {[v.marca, v.modelo].filter(Boolean).join(' ')}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Tipo de vehículo</span>
          <select value={f.tipo || ''} onChange={(e) => set('tipo', e.target.value)}>
            <option value="">— Elegir —</option>
            <option>Camión</option>
            <option>Camioneta</option>
          </select>
        </label>
        <label>
          <span>Patente *</span>
          <input required value={f.patente} onChange={(e) => set('patente', e.target.value)} />
        </label>
        <label>
          <span>Marca / modelo</span>
          <input value={f.marca || ''} onChange={(e) => set('marca', e.target.value)} />
        </label>
        <label>
          <span>Vencimiento VTV</span>
          <input type="date" value={f.vtv || ''} onChange={(e) => set('vtv', e.target.value)} />
        </label>
        <label>
          <span>Equipo</span>
          <select value={f.equipo_id} onChange={(e) => set('equipo_id', e.target.value)}>
            <option value="">— Elegir —</option>
            {equipos.rows.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
          </select>
        </label>
      </div>

      <h4>Conductor e inspección</h4>
      <div className="form-grid">
        <label>
          <span>Conductor</span>
          <select value={f.conductor_id} onChange={(e) => elegirConductor(e.target.value)}>
            <option value="">— Elegir —</option>
            {personal.rows.map((p) => (
              <option key={p.id} value={p.id}>
                {nombreCompleto(p)}
                {p.funcion ? ` · ${p.funcion}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Fecha *</span>
          <input type="date" required value={f.fecha} onChange={(e) => set('fecha', e.target.value)} />
        </label>
        <label>
          <span>Hora de inspección</span>
          <input type="time" value={f.hora || ''} onChange={(e) => set('hora', e.target.value)} />
        </label>
        <label>
          <span>Kilometraje inicial</span>
          <input type="number" min="0" step="1" inputMode="numeric" value={f.km_inicial} onChange={(e) => set('km_inicial', e.target.value)} />
        </label>
        <label>
          <span>Kilometraje final</span>
          <input type="number" min="0" step="1" inputMode="numeric" value={f.km_final} onChange={(e) => set('km_final', e.target.value)} />
        </label>
      </div>

      <p className="muted small leyenda">
        Todo viene en <strong>Bien</strong>. Cambiá solo lo que no esté bien. Los puntos marcados <span className="nn">NN</span> son
        no negociables: si no están en Bien, el vehículo no debe moverse.
      </p>

      {SECCIONES_CL.map((s) => (
        <div key={s.id} className="cl-seccion">
          <h4>{s.titulo}</h4>
          {s.items.map((i) => (
            <div key={i.key} className={`cl-item ${f.respuestas[i.key] === 'R' || f.respuestas[i.key] === 'M' ? 'falla' : ''}`}>
              <span className="cl-nombre">
                {i.label} {i.nn && <span className="nn">NN</span>}
              </span>
              <div className="cl-opciones" role="radiogroup" aria-label={i.label}>
                {(s.opciones || ['B', 'R', 'M', 'NA']).map((o) => (
                  <button
                    key={o}
                    type="button"
                    role="radio"
                    aria-checked={f.respuestas[i.key] === o}
                    className={`op ${ESTADOS[o].clase} ${f.respuestas[i.key] === o ? 'on' : ''}`}
                    onClick={() => responder(i.key, o)}
                  >
                    {ESTADOS[o].label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}

      <h4>Observaciones pos-operacional</h4>
      <div className="form-grid">
        <div className="full">
          <span className="lbl">Necesita realizarse</span>
          <div className="toggle">
            <button type="button" className={f.necesita_reparacion ? 'on out' : ''} onClick={() => set('necesita_reparacion', true)}>
              Sí
            </button>
            <button type="button" className={!f.necesita_reparacion ? 'on in' : ''} onClick={() => set('necesita_reparacion', false)}>
              No
            </button>
          </div>
        </div>
        <label className="full">
          <span>Motivo</span>
          <textarea rows={2} value={f.motivo || ''} onChange={(e) => set('motivo', e.target.value)} />
        </label>
        <label>
          <span>Revisado por (supervisor / mecánico)</span>
          <input value={f.revisado_por || ''} onChange={(e) => set('revisado_por', e.target.value)} />
        </label>
        <label className="full">
          <span>Observaciones de choques y raspaduras</span>
          <textarea rows={3} value={f.choques || ''} onChange={(e) => set('choques', e.target.value)} placeholder="Ej.: raspón en paragolpes trasero izquierdo" />
        </label>
      </div>

      {!editando && (
        <label className="check afirmo">
          <input type="checkbox" required checked={afirmo} onChange={(e) => setAfirmo(e.target.checked)} />
          <span>Afirmo que lo registrado en este formato es conforme a lo verificado en la fecha y hora.</span>
        </label>
      )}

      {msg && <p className="error">{msg}</p>}
      <div className="form-actions sticky cl-pie">
        {nn.length > 0 ? (
          <div className="alerta-nn">
            <strong>No mover el vehículo.</strong> Fallas en puntos no negociables: {nn.map((i) => i.label).join(', ')}.
          </div>
        ) : novs.length > 0 ? (
          <div className="alerta-nov">
            {novs.length} ítem{novs.length > 1 ? 's' : ''} con novedades: {novs.map((i) => i.label).join(', ')}.
          </div>
        ) : null}
        <button className="btn primary big" disabled={guardando}>
          {guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Guardar check list'}
        </button>
      </div>
    </form>
  )
}

/* ---------------------------------------------------------------- Ver */

function VerChecklist({ id, datos, onVolver, onEditar }) {
  const { esGestorChecklist } = usePermisos()
  const [c, setC] = useState(null)
  const [bajando, setBajando] = useState(false)
  async function bajar() {
    setBajando(true)
    try {
      await descargarPlanillaChecklist(c, datos.equipos.rows.find((e) => e.id === c.equipo_id)?.nombre)
    } catch (e) {
      window.alert('No se pudo generar la planilla: ' + e.message)
    }
    setBajando(false)
  }
  useEffect(() => {
    supabase
      .from('checklists_vehiculos')
      .select('*')
      .eq('id', id)
      .single()
      .then(({ data }) => setC(data))
  }, [id])
  if (!c) return <p className="muted">Cargando…</p>
  const nn = fallasNN(c.respuestas)
  const equipo = datos.equipos.rows.find((e) => e.id === c.equipo_id)

  return (
    <section className="card">
      <div className="card-head">
        <h3>
          Check list · {c.patente} · {fmtFecha(c.fecha)}
        </h3>
        <div className="row-gap">
          {esGestorChecklist && (
            <>
              <button className="btn" disabled={bajando} onClick={bajar}>
                {bajando ? 'Generando…' : '⬇ Planilla Excel'}
              </button>
              <button className="btn" onClick={() => onEditar(c)}>
                Editar
              </button>
            </>
          )}
          <button className="btn ghost" onClick={onVolver}>
            ← Volver
          </button>
        </div>
      </div>
      {!c.apto && (
        <div className="alerta-nn">
          <strong>NO APTO.</strong> Fallas en puntos no negociables: {nn.map((i) => i.label).join(', ')}.
        </div>
      )}
      <dl className="ficha">
        <dt>Vehículo</dt>
        <dd>
          {[c.tipo, c.marca].filter(Boolean).join(' · ') || '—'} · <strong>{c.patente}</strong>
        </dd>
        <dt>Vencimiento VTV</dt>
        <dd>{c.vtv ? fmtFecha(c.vtv) : '—'}</dd>
        <dt>Conductor</dt>
        <dd>{c.conductor || '—'}</dd>
        <dt>Equipo</dt>
        <dd>{equipo?.nombre || '—'}</dd>
        <dt>Fecha y hora</dt>
        <dd>
          {fmtFecha(c.fecha)} {c.hora ? c.hora.slice(0, 5) : ''}
        </dd>
        <dt>Kilometraje</dt>
        <dd>
          inicial {fmtKm(c.km_inicial)} · final {fmtKm(c.km_final)}
        </dd>
        <dt>Cargado por</dt>
        <dd>{c.usuario || '—'}</dd>
      </dl>

      <div className="cl-ver">
        {SECCIONES_CL.map((s) => (
          <div key={s.id} className="cl-ver-sec">
            <h4>{s.titulo}</h4>
            <ul>
              {s.items.map((i) => {
                const v = c.respuestas?.[i.key]
                return (
                  <li key={i.key}>
                    <span>
                      {i.label} {i.nn && <span className="nn">NN</span>}
                    </span>
                    <span className={`chip ${ESTADOS[v]?.clase || ''}`}>{ESTADOS[v]?.label || '—'}</span>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>

      <h4>Observaciones pos-operacional</h4>
      <dl className="ficha">
        <dt>Necesita realizarse</dt>
        <dd>{c.necesita_reparacion ? 'Sí' : 'No'}</dd>
        <dt>Motivo</dt>
        <dd className="pre">{c.motivo || '—'}</dd>
        <dt>Revisado por</dt>
        <dd>{c.revisado_por || '—'}</dd>
        <dt>Choques y raspaduras</dt>
        <dd className="pre">{c.choques || '—'}</dd>
      </dl>
    </section>
  )
}
