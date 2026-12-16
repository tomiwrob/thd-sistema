import { useEffect, useState } from 'react'
import { traducirError } from '../components/CrudTable'
import { supabase } from '../supabase'
import { usePermisos } from '../permisos'
import { exportarExcel, fmtFecha, hoy, useRows } from '../util'
import { descargarPlanillaMantenimiento } from '../planillaMantenimiento'

export const MECANICOS = ['Suarez Pablo', 'Gustavo Mengarelli']
// Centros de costo que aparecen en Máquinas
const CENTROS_MAQUINAS = ['H510', 'H520', 'H520IR', 'H532']
const nombreCentro = (c) => (c ? (c.nombre || '').split(' - ')[0] : '')

const inicioMes = () => hoy().slice(0, 8) + '01'
const fmtKm = (n) => (n === null || n === undefined || n === '' ? '—' : Number(n).toLocaleString('es-AR'))

/** categoria: 'vehiculo' | 'maquina' */
export default function Mantenimiento({ categoria, usuario }) {
  const [modo, setModo] = useState({ tipo: 'lista' })
  const datos = {
    vehiculos: useRows('vehiculos', { order: 'patente' }),
    centros: useRows('centros_costo', { order: 'codigo' }),
    equipos: useRows('equipos', { order: 'nombre' }),
    maquinas: useRows('maquinas', { order: 'descripcion' }),
  }
  const centrosMaq = CENTROS_MAQUINAS.map((c) => datos.centros.rows.find((x) => x.codigo === c)).filter(Boolean)
  const volver = () => setModo({ tipo: 'lista' })
  const props = { categoria, datos, centrosMaq, usuario }

  if (modo.tipo === 'nuevo') return <FormMantenimiento {...props} onListo={volver} />
  if (modo.tipo === 'editar') return <FormMantenimiento {...props} inicial={modo.m} onListo={volver} />
  if (modo.tipo === 'ver') return <VerMantenimiento {...props} id={modo.id} onVolver={volver} onEditar={(m) => setModo({ tipo: 'editar', m })} />
  return (
    <ListaMantenimientos
      {...props}
      onNuevo={() => setModo({ tipo: 'nuevo' })}
      onVer={(id) => setModo({ tipo: 'ver', id })}
      onEditar={(m) => setModo({ tipo: 'editar', m })}
    />
  )
}

const esVehiculo = (categoria) => categoria === 'vehiculo'

/* ---------------------------------------------------------------- Lista */

function ListaMantenimientos({ categoria, datos, centrosMaq, onNuevo, onVer, onEditar }) {
  const { esGestorChecklist } = usePermisos()
  const [desde, setDesde] = useState(inicioMes())
  const [hasta, setHasta] = useState(hoy())
  const [buscar, setBuscar] = useState('')
  const [centro, setCentro] = useState('')
  const [rows, setRows] = useState([])
  const [cargando, setCargando] = useState(true)
  const [msg, setMsg] = useState(null)
  const veh = esVehiculo(categoria)
  const centroDe = (id) => datos.centros.rows.find((c) => c.id === id)

  async function cargar() {
    setCargando(true)
    let q = supabase.from('mantenimientos').select('*').eq('categoria', categoria).gte('fecha', desde).lte('fecha', hasta)
    if (buscar.trim()) {
      const t = buscar.trim().replace(/[,()]/g, ' ')
      q = q.or(`dominio.ilike.%${t}%,vehiculo.ilike.%${t}%,reparaciones.ilike.%${t}%`)
    }
    if (centro) q = q.eq('centro_costo_id', Number(centro))
    const { data, error } = await q.order('fecha', { ascending: false }).order('id', { ascending: false })
    if (error) setMsg(error.message)
    else setMsg(null)
    setRows(data || [])
    setCargando(false)
  }

  useEffect(() => {
    cargar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desde, hasta, buscar, centro, categoria])

  async function borrar(m) {
    if (!window.confirm(`¿Eliminar el mantenimiento de ${m.dominio || m.vehiculo || 'este registro'} del ${fmtFecha(m.fecha)}?`)) return
    const { error } = await supabase.from('mantenimientos').delete().eq('id', m.id)
    if (error) return setMsg(traducirError(error))
    cargar()
  }

  function exportar() {
    const filas = rows.map((m) => ({
      Fecha: fmtFecha(m.fecha),
      ...(veh ? {} : { 'Centro de costo': nombreCentro(centroDe(m.centro_costo_id)) }),
      [veh ? 'Vehículo' : 'Máquina']: m.vehiculo || '',
      Dominio: m.dominio || '',
      Kilometraje: m.kilometraje ?? '',
      Mecánico: m.mecanico || '',
      'Reparaciones al rodado/maquinaria': m.reparaciones || '',
      'Cargado por': m.usuario || '',
    }))
    exportarExcel(`Mantenimiento_${veh ? 'vehiculos' : 'maquinas'}_${desde}_a_${hasta}.xlsx`, { Mantenimientos: filas })
  }

  return (
    <section className="card">
      <div className="card-head">
        <h3>Mantenimiento de {veh ? 'vehículos' : 'máquinas'}</h3>
        <div className="row-gap">
          {esGestorChecklist && (
            <button className="btn ghost" onClick={exportar} disabled={!rows.length}>
              ⬇ Excel
            </button>
          )}
          <button className="btn primary" onClick={onNuevo}>
            + Nuevo mantenimiento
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
        {!veh && (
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
        )}
        <label>
          <span>Buscar</span>
          <input
            type="search"
            placeholder={veh ? 'Patente, vehículo o reparación…' : 'Máquina, dominio o reparación…'}
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
          />
        </label>
      </div>
      {msg && <p className="error">{msg}</p>}

      {cargando ? (
        <p className="muted">Cargando…</p>
      ) : rows.length === 0 ? (
        <p className="muted">No hay mantenimientos en estas fechas.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                {!veh && <th>Centro de costo</th>}
                <th>{veh ? 'Vehículo' : 'Máquina'}</th>
                <th>Dominio</th>
                <th>Kilometraje</th>
                <th>Mecánico</th>
                <th>Reparaciones</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className="clickable" onClick={() => onVer(m.id)}>
                  <td data-label="Fecha">{fmtFecha(m.fecha)}</td>
                  {!veh && <td data-label="Centro de costo">{nombreCentro(centroDe(m.centro_costo_id)) || '—'}</td>}
                  <td data-label={veh ? 'Vehículo' : 'Máquina'}>{m.vehiculo || '—'}</td>
                  <td data-label="Dominio">
                    <strong>{m.dominio || '—'}</strong>
                  </td>
                  <td data-label="Kilometraje">{fmtKm(m.kilometraje)}</td>
                  <td data-label="Mecánico">{m.mecanico || '—'}</td>
                  <td data-label="Reparaciones" className="resumen-texto">
                    {(m.reparaciones || '').length > 70 ? m.reparaciones.slice(0, 70) + '…' : m.reparaciones}
                  </td>
                  <td className="acciones" onClick={(e) => e.stopPropagation()}>
                    <button className="btn small" onClick={() => onVer(m.id)}>
                      Ver
                    </button>
                    {esGestorChecklist && (
                      <>
                        <button
                          className="btn small ghost"
                          title="Descargar en el formato FR-2020-4.1.1"
                          onClick={() => descargarPlanillaMantenimiento(m).catch((e) => setMsg(e.message))}
                        >
                          ⬇ Planilla
                        </button>
                        <button className="btn small ghost" onClick={() => onEditar(m)}>
                          Editar
                        </button>
                        <button className="btn small danger" onClick={() => borrar(m)}>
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

function FormMantenimiento({ categoria, datos, centrosMaq, usuario, inicial, onListo }) {
  const veh = esVehiculo(categoria)
  const editando = Boolean(inicial)
  const [f, setF] = useState(() =>
    inicial
      ? {
          ...inicial,
          vehiculo_id: inicial.vehiculo_id ? String(inicial.vehiculo_id) : '',
          centro_costo_id: inicial.centro_costo_id ? String(inicial.centro_costo_id) : '',
          kilometraje: inicial.kilometraje ?? '',
        }
      : { fecha: hoy(), vehiculo_id: '', centro_costo_id: '', vehiculo: '', dominio: '', kilometraje: '', mecanico: '', reparaciones: '' },
  )
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState(null)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))

  function elegirVehiculo(id) {
    const v = datos.vehiculos.rows.find((x) => String(x.id) === String(id))
    setF((x) => ({
      ...x,
      vehiculo_id: id,
      vehiculo: v ? [v.marca, v.modelo].filter(Boolean).join(' ') : '',
      dominio: v ? v.patente || '' : '',
    }))
  }

  function elegirCentro(id) {
    const c = datos.centros.rows.find((x) => String(x.id) === String(id))
    setF((x) => ({ ...x, centro_costo_id: id, vehiculo: c ? nombreCentro(c) : x.vehiculo }))
  }

  // Máquinas cargadas en Administración para los equipos del centro elegido (sugerencias)
  const equiposCentro = datos.equipos.rows.filter((e) => String(e.centro_costo_id) === String(f.centro_costo_id)).map((e) => e.id)
  const maquinasCentro = datos.maquinas.rows.filter((m) => equiposCentro.includes(m.equipo_id))

  async function guardar(e) {
    e.preventDefault()
    setMsg(null)
    if (veh && !f.vehiculo_id) return setMsg('Elegí el vehículo.')
    if (!veh && !f.centro_costo_id) return setMsg('Elegí el centro de costo.')
    if (!f.mecanico) return setMsg('Elegí el mecánico.')
    if (!f.reparaciones.trim()) return setMsg('Escribí las reparaciones realizadas.')
    setGuardando(true)
    const fila = {
      categoria,
      fecha: f.fecha,
      vehiculo_id: veh && f.vehiculo_id ? Number(f.vehiculo_id) : null,
      centro_costo_id: !veh && f.centro_costo_id ? Number(f.centro_costo_id) : null,
      vehiculo: f.vehiculo?.trim() || null,
      dominio: f.dominio?.trim().toUpperCase() || null,
      kilometraje: f.kilometraje === '' || f.kilometraje === null ? null : Number(f.kilometraje),
      mecanico: f.mecanico,
      reparaciones: f.reparaciones.trim(),
    }
    const { error } = editando
      ? await supabase.from('mantenimientos').update(fila).eq('id', inicial.id)
      : await supabase.from('mantenimientos').insert({ ...fila, usuario })
    setGuardando(false)
    if (error) return setMsg(traducirError(error))
    onListo()
  }

  return (
    <form className="card" onSubmit={guardar}>
      <div className="card-head">
        <h3>
          {editando ? 'Editar mantenimiento' : 'Nuevo mantenimiento'} · {veh ? 'Vehículo' : 'Máquina'}
        </h3>
        <button type="button" className="btn ghost" onClick={onListo}>
          ← Volver
        </button>
      </div>
      <p className="muted small">Formulario mantenimiento de rodados y maquinarias · FR-2020-4.1.1-REV.1</p>

      <div className="form-grid">
        <label>
          <span>Fecha *</span>
          <input type="date" required value={f.fecha} onChange={(e) => set('fecha', e.target.value)} />
        </label>

        {veh ? (
          <label>
            <span>Vehículo *</span>
            <select required value={f.vehiculo_id} onChange={(e) => elegirVehiculo(e.target.value)}>
              <option value="">— Elegir —</option>
              {datos.vehiculos.rows.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.patente || 'Sin patente'} · {[v.marca, v.modelo].filter(Boolean).join(' ')}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <>
            <label>
              <span>Centro de costo *</span>
              <select required value={f.centro_costo_id} onChange={(e) => elegirCentro(e.target.value)}>
                <option value="">— Elegir —</option>
                {centrosMaq.map((c) => (
                  <option key={c.id} value={c.id}>
                    {nombreCentro(c)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Máquina</span>
              <input
                list="maquinas-centro"
                value={f.vehiculo || ''}
                onChange={(e) => set('vehiculo', e.target.value)}
                placeholder="Ej.: Hanlyma 510"
              />
              <datalist id="maquinas-centro">
                {maquinasCentro.map((m) => (
                  <option key={m.id} value={[m.descripcion, m.identificacion].filter(Boolean).join(' · ')} />
                ))}
              </datalist>
            </label>
          </>
        )}

        <label>
          <span>Dominio</span>
          <input value={f.dominio || ''} onChange={(e) => set('dominio', e.target.value)} placeholder={veh ? '' : 'Patente o n° de serie'} />
        </label>
        <label>
          <span>Kilometraje</span>
          <input
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={f.kilometraje}
            onChange={(e) => set('kilometraje', e.target.value)}
          />
        </label>
        <div className="mecanico">
          <span className="lbl">Mecánico *</span>
          <div className="toggle">
            {MECANICOS.map((n) => (
              <button key={n} type="button" className={f.mecanico === n ? 'on in' : ''} onClick={() => set('mecanico', n)}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <label className="full">
          <span>Reparaciones al rodado/maquinaria *</span>
          <textarea
            rows={8}
            required
            value={f.reparaciones || ''}
            onChange={(e) => set('reparaciones', e.target.value)}
            placeholder="Detalle de los trabajos realizados, repuestos cambiados, etc."
          />
        </label>
      </div>

      {msg && <p className="error">{msg}</p>}
      <div className="form-actions">
        <button className="btn primary big" disabled={guardando}>
          {guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Guardar mantenimiento'}
        </button>
      </div>
    </form>
  )
}

/* ---------------------------------------------------------------- Ver */

function VerMantenimiento({ categoria, datos, id, onVolver, onEditar }) {
  const { esGestorChecklist } = usePermisos()
  const [m, setM] = useState(null)
  const veh = esVehiculo(categoria)
  useEffect(() => {
    supabase
      .from('mantenimientos')
      .select('*')
      .eq('id', id)
      .single()
      .then(({ data }) => setM(data))
  }, [id])
  if (!m) return <p className="muted">Cargando…</p>
  const centro = datos.centros.rows.find((c) => c.id === m.centro_costo_id)

  return (
    <section className="card">
      <div className="card-head">
        <h3>
          Mantenimiento · {m.dominio || m.vehiculo} · {fmtFecha(m.fecha)}
        </h3>
        <div className="row-gap">
          {esGestorChecklist && (
            <>
              <button className="btn" onClick={() => descargarPlanillaMantenimiento(m).catch((e) => window.alert(e.message))}>
                ⬇ Planilla Excel
              </button>
              <button className="btn" onClick={() => onEditar(m)}>
                Editar
              </button>
            </>
          )}
          <button className="btn ghost" onClick={onVolver}>
            ← Volver
          </button>
        </div>
      </div>
      <dl className="ficha">
        <dt>Fecha</dt>
        <dd>{fmtFecha(m.fecha)}</dd>
        {!veh && (
          <>
            <dt>Centro de costo</dt>
            <dd>{nombreCentro(centro) || '—'}</dd>
          </>
        )}
        <dt>{veh ? 'Vehículo' : 'Máquina'}</dt>
        <dd>{m.vehiculo || '—'}</dd>
        <dt>Dominio</dt>
        <dd>{m.dominio || '—'}</dd>
        <dt>Kilometraje</dt>
        <dd>{fmtKm(m.kilometraje)}</dd>
        <dt>Mecánico</dt>
        <dd>{m.mecanico || '—'}</dd>
        <dt>Reparaciones</dt>
        <dd className="pre">{m.reparaciones}</dd>
        <dt>Cargado por</dt>
        <dd>{m.usuario || '—'}</dd>
      </dl>
    </section>
  )
}
