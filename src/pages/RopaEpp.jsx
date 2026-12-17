import { Fragment, useEffect, useMemo, useState } from 'react'
import CrudTable, { traducirError } from '../components/CrudTable'
import { supabase } from '../supabase'
import { exportarExcel, fmtFecha, hoy, nombreCompleto, useRows } from '../util'
import {
  ESTADOS_RENOVACION,
  TIPOS_TALLE,
  estadoRenovacion,
  nombreProducto,
  ordenTalle,
  talleSugerido,
  tallesDe,
} from '../ropa'
import { descargarPlanillaEpp } from '../planillaEpp'

const VISTAS = ['Stock', 'Entregas', 'Renovaciones', 'Productos']
const hace = (meses) => {
  const d = new Date()
  d.setMonth(d.getMonth() - meses)
  return d.toISOString().slice(0, 10)
}

export default function RopaEpp({ usuario }) {
  const [vista, setVista] = useState('Stock')
  const productos = useRows('ropa_productos', { order: 'orden' })
  const personal = useRows('personal', { order: 'apellido' })
  const equipos = useRows('equipos', { order: 'nombre' })
  const [movs, setMovs] = useState([])
  const [cargando, setCargando] = useState(true)
  const [entregarA, setEntregarA] = useState(null) // { personaId, productos: [ids] }

  async function cargarMovs() {
    setCargando(true)
    // Todos los movimientos (son pocos por mes); se piden en tandas por si crecen
    let todos = []
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await supabase
        .from('ropa_movimientos')
        .select('*')
        .order('fecha', { ascending: false })
        .order('id', { ascending: false })
        .range(desde, desde + 999)
      if (error || !data?.length) break
      todos = todos.concat(data)
      if (data.length < 1000) break
    }
    setMovs(todos)
    setCargando(false)
  }
  useEffect(() => {
    cargarMovs()
  }, [])

  const datos = {
    productos: productos.rows,
    activos: productos.rows.filter((p) => p.activo !== false),
    personal: personal.rows,
    equipos: equipos.rows,
    movs,
    cargando,
    usuario,
    producto: (id) => productos.rows.find((p) => p.id === id),
    persona: (id) => personal.rows.find((p) => p.id === id),
    equipo: (id) => equipos.rows.find((e) => e.id === id),
    recargar: cargarMovs,
    recargarPersonal: personal.reload,
  }

  return (
    <div>
      <div className="subtabs">
        {VISTAS.map((v) => (
          <button key={v} className={vista === v ? 'active' : ''} onClick={() => setVista(v)}>
            {v}
          </button>
        ))}
      </div>
      {vista === 'Stock' && <Stock d={datos} />}
      {vista === 'Entregas' && <Entregas d={datos} inicial={entregarA} limpiarInicial={() => setEntregarA(null)} />}
      {vista === 'Renovaciones' && (
        <Renovaciones
          d={datos}
          onEntregar={(personaId, ids) => {
            setEntregarA({ personaId, productos: ids })
            setVista('Entregas')
          }}
        />
      )}
      {vista === 'Productos' && (
        <CrudTable
          title="Productos de ropa y EPP"
          table="ropa_productos"
          order="orden"
          onChange={productos.reload}
          fields={[
            { key: 'nombre', label: 'Producto', required: true },
            { key: 'tipo_modelo', label: 'Tipo / modelo' },
            { key: 'marca', label: 'Marca' },
            {
              key: 'certificacion',
              label: 'Certificación',
              type: 'select',
              options: [
                { value: 'true', label: 'SI' },
                { value: 'false', label: 'NO' },
              ],
              default: 'true',
              mostrar: (r) => (r.certificacion ? 'SI' : 'NO'),
            },
            {
              key: 'tipo_talle',
              label: 'Talles',
              type: 'select',
              required: true,
              default: 'letras',
              options: Object.entries(TIPOS_TALLE).map(([value, label]) => ({ value, label })),
            },
            { key: 'renovacion_meses', label: 'Renovación (meses)', type: 'number', mostrar: (r) => (r.renovacion_meses ? `Cada ${r.renovacion_meses} meses` : '—') },
            { key: 'stock_minimo', label: 'Stock mínimo por talle', type: 'number', default: 0 },
            {
              key: 'activo',
              label: 'Activo',
              type: 'select',
              options: [
                { value: 'true', label: 'Sí' },
                { value: 'false', label: 'No (ya no se usa)' },
              ],
              default: 'true',
              mostrar: (r) => (r.activo === false ? 'No' : 'Sí'),
            },
            { key: 'orden', label: 'Orden en las listas', type: 'number', default: 100 },
          ]}
        />
      )}
    </div>
  )
}

/* ================================================================ STOCK */

function Stock({ d }) {
  const [form, setForm] = useState(null) // null | 'ingreso' | 'ajuste'
  const [msg, setMsg] = useState(null)
  const [verMovs, setVerMovs] = useState(false)

  const stock = useMemo(() => {
    const m = {}
    for (const x of d.movs) {
      const k = `${x.producto_id}|${x.talle}`
      m[k] = (m[k] || 0) + (x.tipo === 'entrega' ? -x.cantidad : x.cantidad)
    }
    return m
  }, [d.movs])
  const talles = (p) => {
    const usados = Object.keys(stock)
      .filter((k) => k.startsWith(`${p.id}|`))
      .map((k) => k.split('|')[1])
    return [...new Set(usados)].sort((a, b) => ordenTalle(p, a) - ordenTalle(p, b))
  }
  const bajos = d.activos.flatMap((p) =>
    p.stock_minimo > 0 ? talles(p).filter((t) => stock[`${p.id}|${t}`] < p.stock_minimo).map((t) => ({ p, t })) : [],
  )

  async function borrar(m) {
    if (!window.confirm('¿Borrar este movimiento? El stock se recalcula.')) return
    const { error } = await supabase.from('ropa_movimientos').delete().eq('id', m.id)
    if (error) return setMsg(traducirError(error))
    d.recargar()
  }

  function exportar() {
    const filas = []
    for (const p of d.productos)
      for (const t of talles(p))
        filas.push({ Producto: p.nombre, 'Tipo / modelo': p.tipo_modelo || '', Marca: p.marca || '', Talle: t, Stock: stock[`${p.id}|${t}`], 'Stock mínimo': p.stock_minimo || 0 })
    const movimientos = d.movs.map((m) => ({
      Fecha: fmtFecha(m.fecha),
      Tipo: m.tipo === 'ingreso' ? 'Ingreso' : m.tipo === 'entrega' ? 'Entrega' : 'Ajuste',
      Producto: nombreProducto(d.producto(m.producto_id)),
      Talle: m.talle,
      Cantidad: m.tipo === 'entrega' ? -m.cantidad : m.cantidad,
      Persona: m.personal_id ? nombreCompleto(d.persona(m.personal_id) || {}) : '',
      Equipo: d.equipo(m.equipo_id)?.nombre || '',
      Observaciones: m.observaciones || '',
      'Cargado por': m.usuario || '',
    }))
    exportarExcel(`Stock_ropa_EPP_${hoy()}.xlsx`, { Stock: filas, Movimientos: movimientos })
  }

  return (
    <>
      {form && <FormStock d={d} tipo={form} onListo={() => (setForm(null), d.recargar())} onCancelar={() => setForm(null)} />}

      <section className="card">
        <div className="card-head">
          <h3>Stock del depósito</h3>
          <div className="row-gap">
            <button className="btn ghost" onClick={exportar}>
              ⬇ Excel
            </button>
            <button className="btn ghost" onClick={() => setForm('ajuste')}>
              Ajuste
            </button>
            <button className="btn primary" onClick={() => setForm('ingreso')}>
              + Ingreso
            </button>
          </div>
        </div>
        {bajos.length > 0 && (
          <div className="aviso ropa-bajo">
            <strong>Stock bajo:</strong>{' '}
            {bajos.map(({ p, t }, i) => (
              <span key={`${p.id}${t}`}>
                {i > 0 && ' · '}
                {p.nombre}
                {t !== 'Único' ? ` ${t}` : ''} ({stock[`${p.id}|${t}`]} de {p.stock_minimo})
              </span>
            ))}
          </div>
        )}
        {msg && <p className="error">{msg}</p>}
        {d.cargando ? (
          <p className="muted">Cargando…</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Stock por talle</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {d.activos.map((p) => {
                  const ts = talles(p)
                  const total = ts.reduce((s, t) => s + stock[`${p.id}|${t}`], 0)
                  return (
                    <tr key={p.id}>
                      <td data-label="Producto">
                        <strong>{p.nombre}</strong>
                        <div className="muted small">
                          {[p.tipo_modelo, p.marca, p.renovacion_meses && `se renueva cada ${p.renovacion_meses} meses`].filter(Boolean).join(' · ')}
                        </div>
                      </td>
                      <td data-label="Stock por talle">
                        {ts.length ? (
                          <div className="talles-stock">
                            {ts.map((t) => {
                              const n = stock[`${p.id}|${t}`]
                              return (
                                <span key={t} className={`talle-stock ${n <= 0 ? 'cero' : n < (p.stock_minimo || 0) ? 'bajo' : ''}`}>
                                  <b>{t === 'Único' ? 'Stock' : t}</b> {n}
                                </span>
                              )
                            })}
                          </div>
                        ) : (
                          <span className="muted">Sin movimientos</span>
                        )}
                      </td>
                      <td data-label="Total">
                        <strong>{total}</strong>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h3>Ingresos y ajustes</h3>
          <button className="btn ghost small" onClick={() => setVerMovs((v) => !v)}>
            {verMovs ? 'Ocultar' : 'Ver'}
          </button>
        </div>
        {verMovs && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Tipo</th>
                  <th>Producto</th>
                  <th>Talle</th>
                  <th>Cantidad</th>
                  <th>Observaciones</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {d.movs
                  .filter((m) => m.tipo !== 'entrega')
                  .slice(0, 200)
                  .map((m) => (
                    <tr key={m.id}>
                      <td data-label="Fecha">{fmtFecha(m.fecha)}</td>
                      <td data-label="Tipo">
                        <span className={`pill ${m.tipo === 'ingreso' ? 'ingreso' : 'pend'}`}>{m.tipo === 'ingreso' ? '↑ Ingreso' : 'Ajuste'}</span>
                      </td>
                      <td data-label="Producto">{nombreProducto(d.producto(m.producto_id))}</td>
                      <td data-label="Talle">{m.talle}</td>
                      <td data-label="Cantidad">{m.cantidad > 0 ? `+${m.cantidad}` : m.cantidad}</td>
                      <td data-label="Observaciones">{m.observaciones || '—'}</td>
                      <td className="acciones">
                        <button className="btn small danger" onClick={() => borrar(m)}>
                          Borrar
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}

function FormStock({ d, tipo, onListo, onCancelar }) {
  const [fecha, setFecha] = useState(hoy())
  const [productoId, setProductoId] = useState('')
  const [cant, setCant] = useState({}) // talle → cantidad
  const [obs, setObs] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState(null)
  const p = d.producto(Number(productoId))
  const ingreso = tipo === 'ingreso'

  async function guardar(e) {
    e.preventDefault()
    setMsg(null)
    const filas = Object.entries(cant)
      .map(([talle, v]) => ({ talle, cantidad: parseInt(v, 10) }))
      .filter((x) => x.cantidad && !Number.isNaN(x.cantidad))
    if (!p) return setMsg('Elegí el producto.')
    if (!filas.length) return setMsg('Cargá la cantidad de al menos un talle.')
    if (ingreso && filas.some((x) => x.cantidad < 0)) return setMsg('En un ingreso las cantidades tienen que ser positivas. Para restar usá “Ajuste”.')
    if (!ingreso && !obs.trim()) return setMsg('Escribí el motivo del ajuste (conteo, rotura, pérdida…).')
    setGuardando(true)
    const { error } = await supabase.from('ropa_movimientos').insert(
      filas.map((x) => ({ fecha, tipo, producto_id: p.id, talle: x.talle, cantidad: x.cantidad, observaciones: obs.trim() || null, usuario: d.usuario })),
    )
    setGuardando(false)
    if (error) return setMsg(traducirError(error))
    onListo()
  }

  return (
    <form className="card form-ropa" onSubmit={guardar}>
      <div className="card-head">
        <h3>{ingreso ? 'Ingreso al depósito' : 'Ajuste de stock'}</h3>
        <button type="button" className="btn ghost" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
      <p className="muted small">
        {ingreso
          ? 'Cargá lo que llegó al depósito (compra o devolución). Completá solo los talles que ingresaron.'
          : 'Para corregir el stock después de un conteo, o por rotura o pérdida. Usá números negativos para restar (ej.: -2).'}
      </p>
      <div className="form-grid">
        <label>
          <span>Fecha *</span>
          <input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </label>
        <label>
          <span>Producto *</span>
          <select required value={productoId} onChange={(e) => (setProductoId(e.target.value), setCant({}))}>
            <option value="">— Elegir —</option>
            {d.activos.map((x) => (
              <option key={x.id} value={x.id}>
                {nombreProducto(x)}
              </option>
            ))}
          </select>
        </label>
        <label className="full">
          <span>{ingreso ? 'Observaciones (remito, proveedor…)' : 'Motivo del ajuste *'}</span>
          <input value={obs} onChange={(e) => setObs(e.target.value)} />
        </label>
      </div>
      {p && (
        <div className="talles-carga">
          {tallesDe(p).map((t) => (
            <label key={t}>
              <span>{t === 'Único' ? 'Cantidad' : `Talle ${t}`}</span>
              <input
                type="number"
                inputMode="numeric"
                min={ingreso ? 0 : undefined}
                step="1"
                value={cant[t] ?? ''}
                onChange={(e) => setCant((c) => ({ ...c, [t]: e.target.value }))}
              />
            </label>
          ))}
        </div>
      )}
      {msg && <p className="error">{msg}</p>}
      <div className="form-actions">
        <button className="btn primary" disabled={guardando}>
          {guardando ? 'Guardando…' : ingreso ? 'Guardar ingreso' : 'Guardar ajuste'}
        </button>
      </div>
    </form>
  )
}

/* ================================================================ ENTREGAS */

function Entregas({ d, inicial, limpiarInicial }) {
  const [nueva, setNueva] = useState(Boolean(inicial))
  const [desde, setDesde] = useState(hace(3))
  const [hasta, setHasta] = useState(hoy())
  const [equipo, setEquipo] = useState('')
  const [buscar, setBuscar] = useState('')
  const [msg, setMsg] = useState(null)
  useEffect(() => {
    if (inicial) setNueva(true)
  }, [inicial])

  const t = buscar.trim().toLowerCase()
  const entregas = d.movs.filter(
    (m) =>
      m.tipo === 'entrega' &&
      m.fecha >= desde &&
      m.fecha <= hasta &&
      (!equipo || String(m.equipo_id) === equipo) &&
      (!t || nombreCompleto(d.persona(m.personal_id) || {}).toLowerCase().includes(t)),
  )
  // Agrupadas por fecha y persona
  const grupos = []
  for (const m of entregas) {
    const k = `${m.fecha}|${m.personal_id}`
    let g = grupos.find((x) => x.k === k)
    if (!g) grupos.push((g = { k, fecha: m.fecha, personal_id: m.personal_id, equipo_id: m.equipo_id, items: [] }))
    g.items.push(m)
  }

  async function planilla(personaId) {
    const persona = d.persona(personaId)
    if (!persona) return
    // Se leen de la base para incluir la entrega recién guardada
    const { data, error } = await supabase
      .from('ropa_movimientos')
      .select('*')
      .eq('tipo', 'entrega')
      .eq('personal_id', personaId)
      .gte('fecha', hace(12))
      .order('fecha')
    if (error) return setMsg(error.message)
    const lineas = (data || []).map((m) => ({ ...m, producto: d.producto(m.producto_id) }))
    if (!lineas.length) return setMsg('Esta persona no tiene entregas en los últimos 12 meses.')
    try {
      await descargarPlanillaEpp(persona, d.equipo(persona.equipo_id)?.nombre, lineas)
    } catch (e) {
      setMsg(e.message)
    }
  }

  async function borrar(m) {
    if (!window.confirm(`¿Borrar la entrega de ${nombreProducto(d.producto(m.producto_id))} (${m.talle})? Vuelve al stock.`)) return
    const { error } = await supabase.from('ropa_movimientos').delete().eq('id', m.id)
    if (error) return setMsg(traducirError(error))
    d.recargar()
  }

  function exportar() {
    exportarExcel(`Entregas_ropa_EPP_${desde}_a_${hasta}.xlsx`, {
      Entregas: entregas.map((m) => {
        const pe = d.persona(m.personal_id) || {}
        const pr = d.producto(m.producto_id) || {}
        return {
          Fecha: fmtFecha(m.fecha),
          Apellido: pe.apellido || '',
          Nombre: pe.nombre || '',
          CUIL: pe.cuil || '',
          Equipo: d.equipo(m.equipo_id)?.nombre || '',
          Producto: pr.nombre || '',
          'Tipo / modelo': pr.tipo_modelo || '',
          Marca: pr.marca || '',
          Talle: m.talle,
          Cantidad: m.cantidad,
          Observaciones: m.observaciones || '',
        }
      }),
    })
  }

  return (
    <>
      {nueva && (
        <NuevaEntrega
          d={d}
          inicial={inicial}
          onListo={(personaId) => {
            setNueva(false)
            limpiarInicial()
            d.recargar()
            if (personaId && window.confirm('Entrega guardada. ¿Descargar la planilla 299/11 para que la firme?')) setTimeout(() => planilla(personaId), 600)
          }}
          onCancelar={() => (setNueva(false), limpiarInicial())}
        />
      )}
      <section className="card">
        <div className="card-head">
          <h3>Entregas</h3>
          <div className="row-gap">
            <button className="btn ghost" onClick={exportar} disabled={!entregas.length}>
              ⬇ Excel
            </button>
            {!nueva && (
              <button className="btn primary" onClick={() => setNueva(true)}>
                + Nueva entrega
              </button>
            )}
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
            <span>Equipo</span>
            <select value={equipo} onChange={(e) => setEquipo(e.target.value)}>
              <option value="">Todos</option>
              {d.equipos.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Persona</span>
            <input type="search" placeholder="Apellido o nombre…" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          </label>
        </div>
        {msg && <p className="error">{msg}</p>}
        {d.cargando ? (
          <p className="muted">Cargando…</p>
        ) : !grupos.length ? (
          <p className="muted">No hay entregas con estos filtros.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Persona</th>
                  <th>Equipo</th>
                  <th>Entregado</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {grupos.map((g) => (
                  <tr key={g.k}>
                    <td data-label="Fecha">{fmtFecha(g.fecha)}</td>
                    <td data-label="Persona">
                      <strong>{nombreCompleto(d.persona(g.personal_id) || {}) || '—'}</strong>
                    </td>
                    <td data-label="Equipo">{d.equipo(g.equipo_id)?.nombre || '—'}</td>
                    <td data-label="Entregado">
                      <div className="entrega-items">
                        {g.items.map((m) => (
                          <span key={m.id} className="entrega-item">
                            {m.cantidad} × {d.producto(m.producto_id)?.nombre}
                            {m.talle !== 'Único' && <b> {m.talle}</b>}
                            <button type="button" title="Borrar esta línea" onClick={() => borrar(m)}>
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="acciones">
                      <button className="btn small" title="Planilla Res. 299/11 con las entregas de los últimos 12 meses" onClick={() => planilla(g.personal_id)}>
                        ⬇ Planilla 299/11
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}

function NuevaEntrega({ d, inicial, onListo, onCancelar }) {
  const [fecha, setFecha] = useState(hoy())
  const [personaId, setPersonaId] = useState(inicial?.personaId ? String(inicial.personaId) : '')
  const [lineas, setLineas] = useState([])
  const [obs, setObs] = useState('')
  const [talles, setTalles] = useState({})
  const [guardarTalles, setGuardarTalles] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState(null)
  const persona = d.persona(Number(personaId))

  const stock = useMemo(() => {
    const m = {}
    for (const x of d.movs) {
      const k = `${x.producto_id}|${x.talle}`
      m[k] = (m[k] || 0) + (x.tipo === 'entrega' ? -x.cantidad : x.cantidad)
    }
    return m
  }, [d.movs])

  // Al elegir persona: sus talles y, si viene de Renovaciones, lo que le toca
  useEffect(() => {
    if (!persona) return
    const tt = { talle_superior: persona.talle_superior || '', talle_pantalon: persona.talle_pantalon || '', talle_calzado: persona.talle_calzado || '' }
    setTalles(tt)
    if (inicial?.productos?.length && String(inicial.personaId) === String(persona.id)) {
      setLineas(
        inicial.productos.map((id) => {
          const p = d.producto(id)
          return { producto_id: String(id), talle: talleSugerido(p, tt), cantidad: 1 }
        }),
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personaId, persona?.id])

  const renov = persona
    ? d.activos
        .filter((p) => p.renovacion_meses)
        .map((p) => ({
          p,
          r: estadoRenovacion(
            p,
            d.movs.filter((m) => m.tipo === 'entrega' && m.personal_id === persona.id && m.producto_id === p.id),
            fecha,
          ),
        }))
    : []
  const leToca = renov.filter((x) => ['vencida', 'nunca'].includes(x.r.estado)).map((x) => x.p)

  const setLinea = (i, k, v) =>
    setLineas((ls) =>
      ls.map((l, j) => {
        if (j !== i) return l
        const n = { ...l, [k]: v }
        if (k === 'producto_id') n.talle = talleSugerido(d.producto(Number(v)), talles)
        return n
      }),
    )
  const agregar = (ids) =>
    setLineas((ls) => [
      ...ls,
      ...ids
        .filter((id) => !ls.some((l) => String(l.producto_id) === String(id)))
        .map((id) => ({ producto_id: String(id), talle: talleSugerido(d.producto(id), talles), cantidad: 1 })),
    ])

  async function guardar(e) {
    e.preventDefault()
    setMsg(null)
    if (!persona) return setMsg('Elegí la persona.')
    const ls = lineas.filter((l) => l.producto_id)
    if (!ls.length) return setMsg('Agregá al menos un producto.')
    if (ls.some((l) => !l.talle)) return setMsg('Elegí el talle de cada producto.')
    if (ls.some((l) => !(Number(l.cantidad) > 0))) return setMsg('Las cantidades tienen que ser mayores a 0.')
    const faltan = ls.filter((l) => (stock[`${l.producto_id}|${l.talle}`] || 0) < Number(l.cantidad))
    if (
      faltan.length &&
      !window.confirm(
        `No alcanza el stock de:\n${faltan
          .map((l) => `· ${d.producto(Number(l.producto_id))?.nombre} ${l.talle}: hay ${stock[`${l.producto_id}|${l.talle}`] || 0}`)
          .join('\n')}\n\n¿Guardar igual? El stock va a quedar en negativo hasta que cargues el ingreso.`,
      )
    )
      return
    setGuardando(true)
    const { error } = await supabase.from('ropa_movimientos').insert(
      ls.map((l) => ({
        fecha,
        tipo: 'entrega',
        producto_id: Number(l.producto_id),
        talle: l.talle,
        cantidad: Number(l.cantidad),
        personal_id: persona.id,
        equipo_id: persona.equipo_id || null,
        observaciones: obs.trim() || null,
        usuario: d.usuario,
      })),
    )
    if (!error && guardarTalles) {
      const cambios = Object.fromEntries(Object.entries(talles).filter(([k, v]) => v && v !== (persona[k] || '')))
      if (Object.keys(cambios).length) {
        await supabase.from('personal').update(cambios).eq('id', persona.id)
        d.recargarPersonal()
      }
    }
    setGuardando(false)
    if (error) return setMsg(traducirError(error))
    onListo(persona.id)
  }

  return (
    <form className="card form-ropa" onSubmit={guardar}>
      <div className="card-head">
        <h3>Nueva entrega</h3>
        <button type="button" className="btn ghost" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
      <div className="form-grid">
        <label>
          <span>Fecha *</span>
          <input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </label>
        <label>
          <span>Persona *</span>
          <select required value={personaId} onChange={(e) => (setPersonaId(e.target.value), setLineas([]))}>
            <option value="">— Elegir —</option>
            {d.personal.map((p) => (
              <option key={p.id} value={p.id}>
                {nombreCompleto(p)}
                {p.equipo_id ? ` · ${d.equipo(p.equipo_id)?.nombre || ''}` : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      {persona && (
        <>
          <div className="talles-persona">
            <span className="lbl">Talles de {persona.nombre}</span>
            {[
              ['talle_superior', 'Remera / camisa / buzo / campera', 'letras'],
              ['talle_pantalon', 'Pantalón', 'pantalon'],
              ['talle_calzado', 'Calzado', 'calzado'],
            ].map(([k, label, tipo]) => (
              <label key={k}>
                <span>{label}</span>
                <select value={talles[k] || ''} onChange={(e) => setTalles((t) => ({ ...t, [k]: e.target.value }))}>
                  <option value="">—</option>
                  {tallesDe({ tipo_talle: tipo }).map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
            ))}
            <label className="check">
              <input type="checkbox" checked={guardarTalles} onChange={(e) => setGuardarTalles(e.target.checked)} />
              <span>Guardar talles en su ficha</span>
            </label>
          </div>

          {renov.length > 0 && (
            <div className="renov-persona">
              {renov.map(({ p, r }) => (
                <span key={p.id} className={`pill ${ESTADOS_RENOVACION[r.estado].clase}`} title={r.ultima ? `Última entrega: ${fmtFecha(r.ultima)}` : 'Nunca se le entregó'}>
                  {p.nombre}: {r.estado === 'nunca' ? 'sin entregas' : r.estado === 'vencida' ? `le toca (desde ${fmtFecha(r.proxima)})` : `próxima ${fmtFecha(r.proxima)}`}
                </span>
              ))}
              {leToca.length > 0 && (
                <button type="button" className="btn small primary" onClick={() => agregar(leToca.map((p) => p.id))}>
                  + Agregar lo que le toca ({leToca.length})
                </button>
              )}
            </div>
          )}

          <table className="lineas-entrega">
            <thead>
              <tr>
                <th>Producto</th>
                <th>Talle</th>
                <th>Cantidad</th>
                <th>En stock</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lineas.map((l, i) => {
                const p = d.producto(Number(l.producto_id))
                const hay = stock[`${l.producto_id}|${l.talle}`] || 0
                return (
                  <tr key={i}>
                    <td>
                      <select value={l.producto_id} onChange={(e) => setLinea(i, 'producto_id', e.target.value)}>
                        <option value="">— Elegir —</option>
                        {d.activos.map((x) => (
                          <option key={x.id} value={x.id}>
                            {nombreProducto(x)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select value={l.talle} onChange={(e) => setLinea(i, 'talle', e.target.value)} disabled={!p}>
                        <option value="">—</option>
                        {tallesDe(p).map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input type="number" min="1" step="1" value={l.cantidad} onChange={(e) => setLinea(i, 'cantidad', e.target.value)} />
                    </td>
                    <td className={l.talle && hay < Number(l.cantidad) ? 'falta' : ''}>{l.talle ? hay : '—'}</td>
                    <td>
                      <button type="button" className="btn small ghost" onClick={() => setLineas((ls) => ls.filter((_, j) => j !== i))}>
                        ×
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <button type="button" className="btn ghost small" onClick={() => setLineas((ls) => [...ls, { producto_id: '', talle: '', cantidad: 1 }])}>
            + Agregar producto
          </button>
          <label className="full obs-entrega">
            <span>Observaciones</span>
            <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ej.: reposición por rotura" />
          </label>
        </>
      )}
      {msg && <p className="error">{msg}</p>}
      <div className="form-actions">
        <button className="btn primary" disabled={guardando || !persona}>
          {guardando ? 'Guardando…' : 'Guardar entrega'}
        </button>
      </div>
    </form>
  )
}

/* ================================================================ RENOVACIONES */

function Renovaciones({ d, onEntregar }) {
  const [equipo, setEquipo] = useState('')
  const [filtro, setFiltro] = useState('toca')
  const hoyIso = hoy()
  const renovables = d.activos.filter((p) => p.renovacion_meses)

  const filas = d.personal
    .filter((pe) => pe.equipo_id && (!equipo || String(pe.equipo_id) === equipo))
    .map((pe) => {
      const est = renovables.map((p) => ({
        p,
        r: estadoRenovacion(
          p,
          d.movs.filter((m) => m.tipo === 'entrega' && m.personal_id === pe.id && m.producto_id === p.id),
          hoyIso,
        ),
      }))
      return { pe, est, toca: est.filter((x) => ['vencida', 'nunca'].includes(x.r.estado)), proximas: est.filter((x) => x.r.estado === 'proxima') }
    })
    .filter((f) => (filtro === 'toca' ? f.toca.length : filtro === 'proxima' ? f.proximas.length : true))

  const totalToca = d.personal.filter((pe) => pe.equipo_id).length

  return (
    <section className="card">
      <div className="card-head">
        <h3>Renovaciones de ropa</h3>
      </div>
      <p className="muted small">
        Remeras, camisas, pantalones y botines se renuevan cada 6 meses; buzos y camperas, cada año (se cambia en Productos). Se cuenta desde la última
        entrega a cada persona. Solo se muestra el personal asignado a un equipo ({totalToca} personas).
      </p>
      <div className="filtros">
        <label>
          <span>Mostrar</span>
          <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="toca">A quién le toca</option>
            <option value="proxima">Le toca el próximo mes</option>
            <option value="todos">Todos</option>
          </select>
        </label>
        <label>
          <span>Equipo</span>
          <select value={equipo} onChange={(e) => setEquipo(e.target.value)}>
            <option value="">Todos</option>
            {d.equipos.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
          </select>
        </label>
      </div>
      {d.cargando ? (
        <p className="muted">Cargando…</p>
      ) : !filas.length ? (
        <p className="muted">{filtro === 'toca' ? 'A nadie le toca renovar ropa. 👍' : 'No hay personas con este filtro.'}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Persona</th>
                <th>Equipo</th>
                <th>Estado de su ropa</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filas.map(({ pe, est, toca }) => (
                <tr key={pe.id}>
                  <td data-label="Persona">
                    <strong>{nombreCompleto(pe)}</strong>
                    <div className="muted small">
                      {[pe.talle_superior && `Talle ${pe.talle_superior}`, pe.talle_pantalon && `Pantalón ${pe.talle_pantalon}`, pe.talle_calzado && `Calzado ${pe.talle_calzado}`]
                        .filter(Boolean)
                        .join(' · ') || 'Sin talles cargados'}
                    </div>
                  </td>
                  <td data-label="Equipo">{d.equipo(pe.equipo_id)?.nombre}</td>
                  <td data-label="Estado">
                    <div className="renov-persona">
                      {est.map(({ p, r }) => (
                        <span
                          key={p.id}
                          className={`pill ${ESTADOS_RENOVACION[r.estado].clase}`}
                          title={r.ultima ? `Última entrega: ${fmtFecha(r.ultima)} · próxima: ${fmtFecha(r.proxima)}` : 'Nunca se le entregó'}
                        >
                          {p.nombre}
                          {r.proxima && r.estado !== 'ok' ? ` · ${fmtFecha(r.proxima)}` : ''}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="acciones">
                    {toca.length > 0 && (
                      <button className="btn small primary" onClick={() => onEntregar(pe.id, toca.map((x) => x.p.id))}>
                        Entregar ({toca.length})
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="leyenda-renov">
        {Object.entries(ESTADOS_RENOVACION).map(([k, v]) => (
          <Fragment key={k}>
            <span className={`pill ${v.clase}`}>{v.label}</span>{' '}
          </Fragment>
        ))}
      </div>
    </section>
  )
}

