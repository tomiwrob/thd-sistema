import { useEffect, useState } from 'react'
import { traducirError } from '../components/CrudTable'
import { supabase } from '../supabase'
import { usePermisos } from '../permisos'
import { exportarExcel, fmtFecha, hoy, useRows } from '../util'
import { CODIGO_FORM, PREGUNTAS_CM, SECCIONES_CM, evaluarCM } from '../checklistMaquinas'
import { descargarPlanillaChecklistMaquina } from '../planillaChecklistMaquina'

// Centros de costo de las tuneleras (mismos que Mantenimiento de máquinas)
const CENTROS_MAQUINAS = ['H510', 'H520', 'H520IR', 'H532']
const norm = (c) => String(c || '').toUpperCase().replace(/[\s._-]+/g, '')
const nombreCentro = (c) => (c ? (c.nombre || '').split(' - ')[0] || c.codigo : '')
const inicioMes = () => hoy().slice(0, 8) + '01'
const ahora = () => new Date().toTimeString().slice(0, 5)

function Resultado({ c }) {
  const { stop, corregir } = evaluarCM(c.respuestas)
  if (c.stop_work || stop.length) return <span className="pill egreso">STOP WORK</span>
  if (corregir.length) return <span className="pill pendiente">OK · {corregir.length} a corregir</span>
  return <span className="pill ingreso">OK</span>
}

export default function ChecklistMaquinas({ usuario }) {
  const [modo, setModo] = useState({ tipo: 'lista' })
  const datos = {
    centros: useRows('centros_costo', { order: 'codigo' }),
    equipos: useRows('equipos', { order: 'nombre' }),
    maquinas: useRows('maquinas', { order: 'descripcion' }),
  }
  const centrosMaq = CENTROS_MAQUINAS.map((cod) => datos.centros.rows.find((x) => norm(x.codigo) === norm(cod))).filter(Boolean)
  const volver = () => setModo({ tipo: 'lista' })
  const props = { datos, centrosMaq, usuario }

  if (modo.tipo === 'nuevo') return <FormCM {...props} onListo={volver} />
  if (modo.tipo === 'editar') return <FormCM {...props} inicial={modo.c} onListo={volver} />
  if (modo.tipo === 'ver') return <VerCM {...props} id={modo.id} onVolver={volver} onEditar={(c) => setModo({ tipo: 'editar', c })} />
  return (
    <ListaCM
      {...props}
      onNuevo={() => setModo({ tipo: 'nuevo' })}
      onVer={(id) => setModo({ tipo: 'ver', id })}
      onEditar={(c) => setModo({ tipo: 'editar', c })}
    />
  )
}

const bajar = (c, datos) =>
  descargarPlanillaChecklistMaquina(c, {
    centro: nombreCentro(datos.centros.rows.find((x) => x.id === c.centro_costo_id)),
    equipo: datos.equipos.rows.find((e) => e.id === c.equipo_id)?.nombre,
  })

/* ---------------------------------------------------------------- Lista */

function ListaCM({ datos, centrosMaq, onNuevo, onVer, onEditar }) {
  const { esGestorChecklist, puedeEditar } = usePermisos()
  const gestor = esGestorChecklist || puedeEditar
  const [desde, setDesde] = useState(inicioMes())
  const [hasta, setHasta] = useState(hoy())
  const [centro, setCentro] = useState('')
  const [soloStop, setSoloStop] = useState(false)
  const [rows, setRows] = useState([])
  const [cargando, setCargando] = useState(true)
  const [msg, setMsg] = useState(null)
  const centroDe = (id) => datos.centros.rows.find((c) => c.id === id)

  async function cargar() {
    setCargando(true)
    let q = supabase.from('checklists_maquinas').select('*').gte('fecha', desde).lte('fecha', hasta)
    if (centro) q = q.eq('centro_costo_id', Number(centro))
    if (soloStop) q = q.eq('stop_work', true)
    const { data, error } = await q.order('fecha', { ascending: false }).order('id', { ascending: false })
    setMsg(error ? error.message : null)
    setRows(data || [])
    setCargando(false)
  }
  useEffect(() => {
    cargar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desde, hasta, centro, soloStop])

  async function borrar(c) {
    if (!window.confirm(`¿Eliminar el check list de ${c.maquina || 'la máquina'} del ${fmtFecha(c.fecha)}?`)) return
    const { error } = await supabase.from('checklists_maquinas').delete().eq('id', c.id)
    if (error) return setMsg(traducirError(error))
    cargar()
  }

  function exportar() {
    const filas = rows.map((c) => {
      const { stop, corregir } = evaluarCM(c.respuestas)
      return {
        Fecha: fmtFecha(c.fecha),
        Hora: (c.hora || '').slice(0, 5),
        'Centro de costo': nombreCentro(centroDe(c.centro_costo_id)),
        Máquina: c.maquina || '',
        Resultado: c.stop_work || stop.length ? 'STOP WORK' : 'Se pueden comenzar los trabajos',
        ...Object.fromEntries(PREGUNTAS_CM.map((p) => [p.texto, (c.respuestas?.[p.key] || '').toUpperCase()])),
        'Acciones disparadas': [...stop, ...corregir].map((p) => p.accion).join(' | '),
        Observaciones: c.observaciones || '',
        Aclaración: c.aclaracion || '',
        'Cargado por': c.usuario || '',
      }
    })
    exportarExcel(`Check_list_maquinas_${desde}_a_${hasta}.xlsx`, { 'Check lists': filas })
  }

  return (
    <section className="card">
      <div className="card-head">
        <h3>Check list &amp; stop work · Máquinas</h3>
        <div className="row-gap">
          {gestor && (
            <button className="btn ghost" onClick={exportar} disabled={!rows.length}>
              ⬇ Excel
            </button>
          )}
          <button className="btn primary" onClick={onNuevo}>
            + Nuevo check list
          </button>
        </div>
      </div>
      <p className="muted small">Formulario check list &amp; stop work · {CODIGO_FORM} · se completa antes de arrancar la tunelera.</p>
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
          <span>Centro de costo</span>
          <select value={centro} onChange={(e) => setCentro(e.target.value)}>
            <option value="">Todos</option>
            {centrosMaq.map((c) => (
              <option key={c.id} value={c.id}>
                {nombreCentro(c)}
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={soloStop} onChange={(e) => setSoloStop(e.target.checked)} />
          <span>Solo STOP WORK</span>
        </label>
      </div>
      {msg && <p className="error">{msg}</p>}
      {cargando ? (
        <p className="muted">Cargando…</p>
      ) : !rows.length ? (
        <p className="muted">No hay check lists en estas fechas.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Centro de costo</th>
                <th>Máquina</th>
                <th>Resultado</th>
                <th>Firmó</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="clickable" onClick={() => onVer(c.id)}>
                  <td data-label="Fecha">
                    {fmtFecha(c.fecha)}
                    {c.hora && <div className="muted small">{c.hora.slice(0, 5)} h</div>}
                  </td>
                  <td data-label="Centro de costo">{nombreCentro(centroDe(c.centro_costo_id)) || '—'}</td>
                  <td data-label="Máquina">
                    <strong>{c.maquina || '—'}</strong>
                  </td>
                  <td data-label="Resultado">
                    <Resultado c={c} />
                  </td>
                  <td data-label="Firmó">{c.aclaracion || c.usuario || '—'}</td>
                  <td className="acciones" onClick={(e) => e.stopPropagation()}>
                    <button className="btn small" onClick={() => onVer(c.id)}>
                      Ver
                    </button>
                    <button className="btn small ghost" title={`Descargar en el formato ${CODIGO_FORM}`} onClick={() => bajar(c, datos).catch((e) => setMsg(e.message))}>
                      ⬇ Planilla
                    </button>
                    {gestor && (
                      <>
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
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

/* ---------------------------------------------------------------- Formulario */

function FormCM({ datos, centrosMaq, usuario, inicial, onListo }) {
  const { misCentros, userId } = usePermisos()
  const editando = Boolean(inicial)
  const centrosElegibles = centrosMaq.filter((c) => !misCentros?.length || misCentros.includes(c.id))
  const [f, setF] = useState(() =>
    inicial
      ? {
          ...inicial,
          hora: (inicial.hora || '').slice(0, 5),
          centro_costo_id: inicial.centro_costo_id ? String(inicial.centro_costo_id) : '',
          equipo_id: inicial.equipo_id ? String(inicial.equipo_id) : '',
          respuestas: { ...(inicial.respuestas || {}) },
          observaciones: inicial.observaciones || '',
          aclaracion: inicial.aclaracion || '',
        }
      : { fecha: hoy(), hora: ahora(), centro_costo_id: '', maquina: '', equipo_id: '', respuestas: {}, observaciones: '', aclaracion: '' },
  )
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState(null)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const responder = (k, v) => setF((x) => ({ ...x, respuestas: { ...x.respuestas, [k]: v } }))

  // Aclaración: el nombre de quien carga
  useEffect(() => {
    if (editando || !userId) return
    supabase
      .from('perfiles')
      .select('nombre')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => data?.nombre && setF((x) => (x.aclaracion ? x : { ...x, aclaracion: data.nombre })))
  }, [editando, userId])
  // Si el jefe tiene un solo centro de tuneleras, viene elegido
  useEffect(() => {
    if (!editando && !f.centro_costo_id && centrosElegibles.length === 1) elegirCentro(String(centrosElegibles[0].id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centrosElegibles.length])

  const equiposCentro = datos.equipos.rows.filter((e) => String(e.centro_costo_id) === String(f.centro_costo_id))
  const maquinasCentro = datos.maquinas.rows.filter((m) => equiposCentro.some((e) => e.id === m.equipo_id))

  function elegirCentro(id) {
    const c = datos.centros.rows.find((x) => String(x.id) === String(id))
    const eqs = datos.equipos.rows.filter((e) => String(e.centro_costo_id) === String(id))
    setF((x) => ({ ...x, centro_costo_id: id, maquina: c ? nombreCentro(c) : '', equipo_id: eqs.length === 1 ? String(eqs[0].id) : '' }))
  }

  const ev = evaluarCM(f.respuestas)
  const stop = ev.stop.length > 0

  async function guardar(e) {
    e.preventDefault()
    setMsg(null)
    if (!f.centro_costo_id) return setMsg('Elegí la máquina (centro de costo).')
    if (ev.faltan.length) return setMsg(`Faltan responder ${ev.faltan.length} pregunta${ev.faltan.length > 1 ? 's' : ''}: ${ev.faltan[0].texto}`)
    if (!f.aclaracion.trim()) return setMsg('Completá la aclaración (nombre de quien firma).')
    setGuardando(true)
    const fila = {
      fecha: f.fecha,
      hora: f.hora || null,
      centro_costo_id: Number(f.centro_costo_id),
      maquina: f.maquina?.trim() || null,
      equipo_id: f.equipo_id ? Number(f.equipo_id) : null,
      respuestas: f.respuestas,
      stop_work: stop,
      observaciones: f.observaciones.trim() || null,
      aclaracion: f.aclaracion.trim(),
    }
    const { error } = editando
      ? await supabase.from('checklists_maquinas').update(fila).eq('id', inicial.id)
      : await supabase.from('checklists_maquinas').insert({ ...fila, usuario })
    setGuardando(false)
    if (error) return setMsg(traducirError(error))
    onListo()
  }

  return (
    <form className="card" onSubmit={guardar}>
      <div className="card-head">
        <h3>{editando ? 'Editar check list' : 'Nuevo check list'} · Tunelera</h3>
        <button type="button" className="btn ghost" onClick={onListo}>
          ← Volver
        </button>
      </div>
      <p className="muted small">Formulario check list &amp; stop work · {CODIGO_FORM}</p>

      <div className="form-grid">
        <label>
          <span>Fecha *</span>
          <input type="date" required value={f.fecha} onChange={(e) => set('fecha', e.target.value)} />
        </label>
        <label>
          <span>Hora</span>
          <input type="time" value={f.hora || ''} onChange={(e) => set('hora', e.target.value)} />
        </label>
        <label>
          <span>Máquina (centro de costo) *</span>
          <select required value={f.centro_costo_id} onChange={(e) => elegirCentro(e.target.value)}>
            <option value="">— Elegir —</option>
            {centrosElegibles.map((c) => (
              <option key={c.id} value={c.id}>
                {nombreCentro(c)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Descripción de la máquina</span>
          <input list="cm-maquinas" value={f.maquina || ''} onChange={(e) => set('maquina', e.target.value)} placeholder="Ej.: Hanlyma 510" />
          <datalist id="cm-maquinas">
            {maquinasCentro.map((m) => (
              <option key={m.id} value={[m.descripcion, m.identificacion].filter(Boolean).join(' · ')} />
            ))}
          </datalist>
        </label>
        {equiposCentro.length > 1 && (
          <label>
            <span>Equipo</span>
            <select value={f.equipo_id} onChange={(e) => set('equipo_id', e.target.value)}>
              <option value="">—</option>
              {equiposCentro.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="cm-lista">
        {SECCIONES_CM.map((s, i) =>
          s.arranque ? (
            <div key={i} className={`cm-arranque ${stop ? 'bloqueado' : ''}`}>
              <strong>{s.titulo}</strong> {stop ? 'NO ARRANCAR LA MÁQUINA (ver arriba)' : s.texto}
            </div>
          ) : (
            <div key={i} className="cm-seccion">
              <h4>{s.titulo}</h4>
              {s.preguntas.map((p) => {
                const v = f.respuestas[p.key]
                const disparada = v === p.malo
                return (
                  <div key={p.key} className={`cm-preg ${disparada ? `alerta ${p.tipo}` : ''} ${!v ? 'sin' : ''}`}>
                    <div className="cm-texto">{p.texto}</div>
                    <div className="toggle cm-sino">
                      {['si', 'no'].map((op) => (
                        <button
                          key={op}
                          type="button"
                          className={v === op ? (op === p.malo ? 'on out' : 'on in') : ''}
                          onClick={() => responder(p.key, op)}
                        >
                          {op === 'si' ? 'SÍ' : 'NO'}
                        </button>
                      ))}
                    </div>
                    {disparada && (
                      <div className="cm-accion">
                        {p.tipo === 'stop' ? '⛔ ' : '⚠️ '}
                        {p.accion}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ),
        )}
      </div>

      <div className={`cm-final ${stop ? 'stop' : ev.faltan.length ? 'pend' : 'ok'}`}>
        {stop ? (
          <>
            <strong>STOP WORK · NO SE PUEDEN COMENZAR LOS TRABAJOS</strong>
            <span>Coordinar con el mecánico: {ev.stop.map((p) => p.texto.replace(/[¿?]/g, '')).join(' · ')}</span>
          </>
        ) : ev.faltan.length ? (
          <span>Faltan {ev.faltan.length} respuesta{ev.faltan.length > 1 ? 's' : ''}.</span>
        ) : (
          <strong>✓ SE PUEDEN COMENZAR LOS TRABAJOS</strong>
        )}
      </div>

      <div className="form-grid">
        <label className="full">
          <span>Observaciones</span>
          <textarea rows={2} value={f.observaciones} onChange={(e) => set('observaciones', e.target.value)} />
        </label>
        <label>
          <span>Aclaración (quien firma) *</span>
          <input required value={f.aclaracion} onChange={(e) => set('aclaracion', e.target.value)} placeholder="Nombre y apellido" />
        </label>
      </div>
      <p className="muted small">La firma se hace a mano sobre la planilla impresa.</p>

      {msg && <p className="error">{msg}</p>}
      <div className="form-actions">
        <button className="btn primary big" disabled={guardando}>
          {guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Guardar check list'}
        </button>
      </div>
    </form>
  )
}

/* ---------------------------------------------------------------- Ver */

function VerCM({ datos, id, onVolver, onEditar }) {
  const { esGestorChecklist, puedeEditar } = usePermisos()
  const [c, setC] = useState(null)
  useEffect(() => {
    supabase
      .from('checklists_maquinas')
      .select('*')
      .eq('id', id)
      .single()
      .then(({ data }) => setC(data))
  }, [id])
  if (!c) return <p className="muted">Cargando…</p>
  const centro = datos.centros.rows.find((x) => x.id === c.centro_costo_id)
  return (
    <section className="card">
      <div className="card-head">
        <h3>
          Check list · {c.maquina || nombreCentro(centro)} · {fmtFecha(c.fecha)}
        </h3>
        <div className="row-gap">
          <button className="btn" onClick={() => bajar(c, datos).catch((e) => window.alert(e.message))}>
            ⬇ Planilla Excel
          </button>
          {(esGestorChecklist || puedeEditar) && (
            <button className="btn" onClick={() => onEditar(c)}>
              Editar
            </button>
          )}
          <button className="btn ghost" onClick={onVolver}>
            ← Volver
          </button>
        </div>
      </div>
      <dl className="ficha">
        <dt>Fecha</dt>
        <dd>
          {fmtFecha(c.fecha)} {c.hora ? `· ${c.hora.slice(0, 5)} h` : ''}
        </dd>
        <dt>Centro de costo</dt>
        <dd>{nombreCentro(centro) || '—'}</dd>
        <dt>Máquina</dt>
        <dd>{c.maquina || '—'}</dd>
        <dt>Resultado</dt>
        <dd>
          <Resultado c={c} />
        </dd>
        <dt>Firmó</dt>
        <dd>{c.aclaracion || '—'}</dd>
        <dt>Cargado por</dt>
        <dd>{c.usuario || '—'}</dd>
        {c.observaciones && (
          <>
            <dt>Observaciones</dt>
            <dd className="pre">{c.observaciones}</dd>
          </>
        )}
      </dl>
      <div className="cm-lista ver">
        {SECCIONES_CM.filter((s) => !s.arranque).map((s, i) => (
          <div key={i} className="cm-seccion">
            <h4>{s.titulo}</h4>
            {s.preguntas.map((p) => {
              const v = c.respuestas?.[p.key]
              const disparada = v === p.malo
              return (
                <div key={p.key} className={`cm-preg ${disparada ? `alerta ${p.tipo}` : ''}`}>
                  <div className="cm-texto">{p.texto}</div>
                  <span className={`pill ${!v ? '' : disparada ? 'egreso' : 'ingreso'}`}>{v ? v.toUpperCase().replace('SI', 'SÍ') : '—'}</span>
                  {disparada && <div className="cm-accion">{p.accion}</div>}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </section>
  )
}
