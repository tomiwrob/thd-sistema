import { useEffect, useState } from 'react'
import CrudTable from '../components/CrudTable'
import { exportarExcel, fmtFecha, nombreCompleto, opciones, useRows } from '../util'
import { supabase } from '../supabase'

const SECCIONES = ['Herramientas', 'EPP', 'Cubiertas', 'Accesorios de máquinas']

export default function Equipos() {
  const centros = useRows('centros_costo', { order: 'codigo' })
  const equipos = useRows('equipos', { order: 'nombre' })
  const [centroId, setCentroId] = useState('')
  const [equipoId, setEquipoId] = useState('')
  const [sec, setSec] = useState(SECCIONES[0])

  const equiposDelCentro = equipos.rows.filter((e) => String(e.centro_costo_id) === String(centroId))

  useEffect(() => {
    if (equiposDelCentro.length === 1) setEquipoId(String(equiposDelCentro[0].id))
    else if (!equiposDelCentro.some((e) => String(e.id) === equipoId)) setEquipoId('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centroId, equipos.rows])

  return (
    <div>
      <section className="card selector">
        <label>
          <span>Centro de costo</span>
          <select value={centroId} onChange={(e) => setCentroId(e.target.value)}>
            <option value="">— Elegir —</option>
            {centros.rows.map((c) => (
              <option key={c.id} value={c.id}>
                {c.codigo} · {c.nombre}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Equipo</span>
          <select value={equipoId} onChange={(e) => setEquipoId(e.target.value)} disabled={!centroId}>
            <option value="">— Elegir —</option>
            {equiposDelCentro.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
          </select>
        </label>
        {centroId && <BotonExportar centro={centros.rows.find((c) => String(c.id) === centroId)} equipos={equiposDelCentro} />}
      </section>

      {!centros.loading && centros.rows.length === 0 && (
        <p className="aviso">Todavía no hay centros de costo. Cargalos en la pestaña “Administración”.</p>
      )}
      {centroId && equiposDelCentro.length === 0 && (
        <p className="aviso">Este centro de costo no tiene equipos. Agregalos en “Administración → Equipos”.</p>
      )}

      {equipoId && (
        <>
          <div className="subtabs">
            {SECCIONES.map((s) => (
              <button key={s} className={s === sec ? 'active' : ''} onClick={() => setSec(s)}>
                {s}
              </button>
            ))}
          </div>
          <DetalleEquipo key={equipoId + sec} equipoId={Number(equipoId)} sec={sec} />
        </>
      )}
    </div>
  )
}

function DetalleEquipo({ equipoId, sec }) {
  const personal = useRows('personal', { order: 'apellido', filter: { equipo_id: equipoId } })
  const vehiculos = useRows('vehiculos', { order: 'marca', filter: { equipo_id: equipoId } })
  const maquinas = useRows('maquinas', { order: 'descripcion', filter: { equipo_id: equipoId } })
  const [vehiculoId, setVehiculoId] = useState('')
  const [maquinaId, setMaquinaId] = useState('')

  if (sec === 'Herramientas')
    return (
      <CrudTable
        title="Herramientas del equipo"
        table="herramientas"
        order="nombre"
        fixed={{ equipo_id: equipoId }}
        fields={[
          { key: 'nombre', label: 'Herramienta', required: true },
          { key: 'cantidad', label: 'Cantidad', type: 'number', required: true, default: 1 },
          { key: 'observaciones', label: 'Observaciones' },
        ]}
      />
    )

  if (sec === 'EPP') return <EppEquipo equipoId={equipoId} personal={personal.rows} />

  if (sec === 'Cubiertas')
    return (
      <>
        <section className="card selector">
          <label>
            <span>Vehículo</span>
            <select value={vehiculoId} onChange={(e) => setVehiculoId(e.target.value)}>
              <option value="">— Elegir —</option>
              {vehiculos.rows.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.marca} {v.modelo || ''} {v.patente ? `· ${v.patente}` : ''}
                </option>
              ))}
            </select>
          </label>
        </section>
        {!vehiculos.loading && vehiculos.rows.length === 0 && (
          <p className="aviso">Este equipo no tiene vehículos. Agregalos en “Administración → Vehículos”.</p>
        )}
        {vehiculoId && (
          <CrudTable
            key={vehiculoId}
            title="Cambios de cubiertas"
            table="cambios_cubiertas"
            order="fecha"
            ascending={false}
            fixed={{ vehiculo_id: Number(vehiculoId) }}
            fields={[
              { key: 'fecha', label: 'Fecha', type: 'date', required: true },
              { key: 'posicion', label: 'Posición (ej. delantera izq.)' },
              { key: 'cantidad', label: 'Cantidad', type: 'number', required: true, default: 1 },
              { key: 'medida_marca', label: 'Medida / marca' },
              { key: 'kilometraje', label: 'Kilometraje', type: 'number' },
              { key: 'observaciones', label: 'Observaciones' },
            ]}
          />
        )}
      </>
    )

  return (
    <>
      <section className="card selector">
        <label>
          <span>Máquina</span>
          <select value={maquinaId} onChange={(e) => setMaquinaId(e.target.value)}>
            <option value="">— Elegir —</option>
            {maquinas.rows.map((m) => (
              <option key={m.id} value={m.id}>
                {m.descripcion} {m.identificacion ? `· ${m.identificacion}` : ''}
              </option>
            ))}
          </select>
        </label>
      </section>
      {!maquinas.loading && maquinas.rows.length === 0 && (
        <p className="aviso">Este equipo no tiene máquinas. Agregalas en “Administración → Máquinas”.</p>
      )}
      {maquinaId && (
        <CrudTable
          key={maquinaId}
          title="Accesorios de la máquina"
          table="accesorios_maquina"
          order="accesorio"
          fixed={{ maquina_id: Number(maquinaId) }}
          fields={[
            { key: 'accesorio', label: 'Accesorio', required: true },
            { key: 'cantidad', label: 'Cantidad', type: 'number', required: true, default: 1 },
            { key: 'observaciones', label: 'Observaciones' },
          ]}
        />
      )}
    </>
  )
}

function BotonExportar({ centro, equipos }) {
  const [cargando, setCargando] = useState(false)

  async function exportar() {
    setCargando(true)
    const ids = equipos.map((e) => e.id)
    const nombreEq = (id) => equipos.find((e) => e.id === id)?.nombre || ''
    const [h, ep, pe, ve, ma, ro, pr] = await Promise.all([
      supabase.from('herramientas').select('*').in('equipo_id', ids).order('nombre'),
      supabase.from('epp').select('*').in('equipo_id', ids),
      supabase.from('personal').select('*'),
      supabase.from('vehiculos').select('*').in('equipo_id', ids),
      supabase.from('maquinas').select('*').in('equipo_id', ids),
      supabase.from('ropa_movimientos').select('*').eq('tipo', 'entrega').in('equipo_id', ids).order('fecha', { ascending: false }),
      supabase.from('ropa_productos').select('*'),
    ])
    const prod = (id) => (pr.data || []).find((p) => p.id === id)
    const vIds = (ve.data || []).map((v) => v.id)
    const mIds = (ma.data || []).map((m) => m.id)
    const [cu, ac] = await Promise.all([
      supabase.from('cambios_cubiertas').select('*').in('vehiculo_id', vIds).order('fecha'),
      supabase.from('accesorios_maquina').select('*').in('maquina_id', mIds).order('accesorio'),
    ])
    const veh = (id) => (ve.data || []).find((v) => v.id === id)
    const maq = (id) => (ma.data || []).find((m) => m.id === id)
    const per = (id) => (pe.data || []).find((p) => p.id === id)

    exportarExcel(`Equipos_${centro.codigo}.xlsx`, {
      Herramientas: (h.data || []).map((r) => ({
        Equipo: nombreEq(r.equipo_id),
        Herramienta: r.nombre,
        Cantidad: Number(r.cantidad),
        Observaciones: r.observaciones || '',
      })),
      'Ropa y EPP entregados': (ro.data || []).map((r) => ({
        Equipo: nombreEq(r.equipo_id),
        Fecha: fmtFecha(r.fecha),
        'Entregado a': nombreCompleto(per(r.personal_id)),
        CUIL: per(r.personal_id)?.cuil || '',
        Producto: prod(r.producto_id)?.nombre || '',
        'Tipo / modelo': prod(r.producto_id)?.tipo_modelo || '',
        Talle: r.talle,
        Cantidad: r.cantidad,
      })),
      'EPP (historial anterior)': (ep.data || []).map((r) => ({
        Equipo: nombreEq(r.equipo_id),
        Elemento: r.elemento,
        Cantidad: Number(r.cantidad),
        Talle: r.talle || '',
        'Entregado a': nombreCompleto(per(r.personal_id)),
        CUIL: per(r.personal_id)?.cuil || '',
        'Fecha entrega': fmtFecha(r.fecha_entrega),
      })),
      Cubiertas: (cu.data || []).map((r) => ({
        Equipo: nombreEq(veh(r.vehiculo_id)?.equipo_id),
        Marca: veh(r.vehiculo_id)?.marca || '',
        Modelo: veh(r.vehiculo_id)?.modelo || '',
        Patente: veh(r.vehiculo_id)?.patente || '',
        Fecha: fmtFecha(r.fecha),
        Posición: r.posicion || '',
        Cantidad: Number(r.cantidad),
        'Medida / marca': r.medida_marca || '',
        Kilometraje: r.kilometraje ?? '',
        Observaciones: r.observaciones || '',
      })),
      'Accesorios máquinas': (ac.data || []).map((r) => ({
        Equipo: nombreEq(maq(r.maquina_id)?.equipo_id),
        Máquina: maq(r.maquina_id)?.descripcion || '',
        Accesorio: r.accesorio,
        Cantidad: Number(r.cantidad),
        Observaciones: r.observaciones || '',
      })),
    })
    setCargando(false)
  }

  return (
    <button className="btn" onClick={exportar} disabled={cargando || !equipos.length}>
      {cargando ? 'Generando…' : '⬇ Excel del centro de costo'}
    </button>
  )
}

/** Ropa y EPP entregados al personal del equipo (se cargan en "Ropa y EPP"). */
function EppEquipo({ equipoId, personal }) {
  const [entregas, setEntregas] = useState([])
  const [productos, setProductos] = useState([])
  const [viejos, setViejos] = useState([])
  const [verViejos, setVerViejos] = useState(false)
  const [cargando, setCargando] = useState(true)
  useEffect(() => {
    if (!equipoId) return
    setCargando(true)
    Promise.all([
      supabase.from('ropa_movimientos').select('*').eq('tipo', 'entrega').eq('equipo_id', equipoId).order('fecha', { ascending: false }),
      supabase.from('ropa_productos').select('id,nombre,tipo_modelo'),
      supabase.from('epp').select('*').eq('equipo_id', equipoId).order('fecha_entrega', { ascending: false }),
    ]).then(([e, p, v]) => {
      setEntregas(e.data || [])
      setProductos(p.data || [])
      setViejos(v.data || [])
      setCargando(false)
    })
  }, [equipoId])
  const per = (id) => personal.find((p) => p.id === id)
  const prod = (id) => productos.find((p) => p.id === id)
  return (
    <section className="card">
      <div className="card-head">
        <h3>Ropa de trabajo y EPP entregados</h3>
      </div>
      <p className="muted small">Las entregas se cargan desde el depósito, en la sección “Ropa y EPP” (administradores).</p>
      {cargando ? (
        <p className="muted">Cargando…</p>
      ) : !entregas.length ? (
        <p className="muted">Todavía no hay entregas al personal de este equipo.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Persona</th>
                <th>Producto</th>
                <th>Talle</th>
                <th>Cantidad</th>
              </tr>
            </thead>
            <tbody>
              {entregas.map((r) => (
                <tr key={r.id}>
                  <td data-label="Fecha">{fmtFecha(r.fecha)}</td>
                  <td data-label="Persona">{nombreCompleto(per(r.personal_id)) || '—'}</td>
                  <td data-label="Producto">{[prod(r.producto_id)?.nombre, prod(r.producto_id)?.tipo_modelo].filter(Boolean).join(' · ')}</td>
                  <td data-label="Talle">{r.talle}</td>
                  <td data-label="Cantidad">{r.cantidad}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {viejos.length > 0 && (
        <>
          <button className="btn ghost small" onClick={() => setVerViejos((v) => !v)}>
            {verViejos ? '▾' : '▸'} Historial anterior ({viejos.length})
          </button>
          {verViejos && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Elemento</th>
                    <th>Talle</th>
                    <th>Cantidad</th>
                    <th>Entregado a</th>
                  </tr>
                </thead>
                <tbody>
                  {viejos.map((r) => (
                    <tr key={r.id}>
                      <td data-label="Fecha">{fmtFecha(r.fecha_entrega)}</td>
                      <td data-label="Elemento">{r.elemento}</td>
                      <td data-label="Talle">{r.talle || '—'}</td>
                      <td data-label="Cantidad">{Number(r.cantidad)}</td>
                      <td data-label="Entregado a">{nombreCompleto(per(r.personal_id)) || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  )
}
