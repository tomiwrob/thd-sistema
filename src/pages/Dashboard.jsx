import { useEffect, useState } from 'react'
import StockCards from '../components/StockCards'
import ResumenEquipo from '../components/ResumenEquipo'
import { supabase } from '../supabase'
import { fmtFecha, hoy } from '../util'
import { usePermisos, usePuedeEditar } from '../permisos'
import { porcentajeEspacio, useEspacio } from './Espacio'

const sumar = (rows) => rows.reduce((t, r) => t + Number(r.cantidad || 0), 0)

export default function Dashboard({ ir }) {
  const [d, setD] = useState(null)
  const [error, setError] = useState(null)
  const [verEquipo, setVerEquipo] = useState(null)
  const puedeEditar = usePuedeEditar()
  const { esSupervisor } = usePermisos()

  useEffect(() => {
    ;(async () => {
      const inicioMes = hoy().slice(0, 8) + '01'
      const hace30 = new Date(Date.now() - 29 * 864e5)
      hace30.setMinutes(hace30.getMinutes() - hace30.getTimezoneOffset())
      const desde = hace30.toISOString().slice(0, 10) < inicioMes ? hace30.toISOString().slice(0, 10) : inicioMes

      const consultas = {
        stock: supabase.from('stock_caneria').select('*'),
        partes: supabase.from('partes_diarios').select('*').gte('fecha', desde).order('fecha', { ascending: false }).order('id', { ascending: false }),
        centros: supabase.from('centros_costo').select('*').order('codigo'),
        equipos: supabase.from('equipos').select('*'),
        obras: supabase.from('obras').select('id,nombre'),
        herramientas: supabase.from('herramientas').select('equipo_id,cantidad'),
        epp: supabase.from('epp').select('equipo_id,cantidad'),
        maquinas: supabase.from('maquinas').select('id,equipo_id'),
        accesorios: supabase.from('accesorios_maquina').select('maquina_id,cantidad'),
        vehiculos: supabase.from('vehiculos').select('id,equipo_id'),
        personal: supabase.from('personal').select('id,equipo_id'),
      }
      const claves = Object.keys(consultas)
      const res = await Promise.all(Object.values(consultas))
      const err = res.find((r) => r.error)
      if (err) return setError(err.error.message)
      const datos = Object.fromEntries(claves.map((k, i) => [k, res[i].data || []]))

      const ids = datos.partes.map((p) => p.id)
      const pp = ids.length ? await supabase.from('parte_personal').select('parte_id').in('parte_id', ids) : { data: [] }
      datos.partePersonal = pp.data || []
      datos.inicioMes = inicioMes
      setD(datos)
    })()
  }, [])

  if (error) return <p className="error">{error}</p>
  if (!d) return <p className="muted">Cargando resumen…</p>

  const hoyStr = hoy()
  const partesMes = d.partes.filter((p) => p.fecha >= d.inicioMes)
  const partesHoy = d.partes.filter((p) => p.fecha === hoyStr)
  const personasDe = (ids) => d.partePersonal.filter((x) => ids.includes(x.parte_id)).length
  const equipo = (id) => d.equipos.find((e) => e.id === id)
  const centro = (id) => d.centros.find((c) => c.id === id)
  const obra = (id) => d.obras.find((o) => o.id === id)

  // Partes por día (últimos 14 días)
  const dias = Array.from({ length: 14 }, (_, i) => {
    const f = new Date(Date.now() - (13 - i) * 864e5)
    f.setMinutes(f.getMinutes() - f.getTimezoneOffset())
    const iso = f.toISOString().slice(0, 10)
    return { iso, n: d.partes.filter((p) => p.fecha === iso).length }
  })
  const maxDia = Math.max(1, ...dias.map((x) => x.n))

  // Partes del mes por centro de costo
  const porCentro = d.centros
    .map((c) => {
      const ps = partesMes.filter((p) => p.centro_costo_id === c.id)
      return { c, partes: ps.length, personas: personasDe(ps.map((p) => p.id)) }
    })
    .filter((x) => x.partes > 0)

  // Stock por equipo / máquina
  const filasEquipos = d.equipos
    .map((e) => {
      const maqIds = d.maquinas.filter((m) => m.equipo_id === e.id).map((m) => m.id)
      return {
        e,
        c: centro(e.centro_costo_id),
        personal: d.personal.filter((p) => p.equipo_id === e.id).length,
        vehiculos: d.vehiculos.filter((v) => v.equipo_id === e.id).length,
        herramientas: sumar(d.herramientas.filter((h) => h.equipo_id === e.id)),
        epp: sumar(d.epp.filter((x) => x.equipo_id === e.id)),
        accesorios: sumar(d.accesorios.filter((a) => maqIds.includes(a.maquina_id))),
      }
    })
    .sort((a, b) => (a.c?.codigo || '').localeCompare(b.c?.codigo || ''))

  return (
    <div className="dash">
      {puedeEditar && <AvisoEspacio ir={ir} />}
      <div className="kpis">
        <Kpi titulo="Partes hoy" valor={partesHoy.length} />
        <Kpi titulo="Personal en obra hoy" valor={personasDe(partesHoy.map((p) => p.id))} />
        <Kpi titulo="Partes este mes" valor={partesMes.length} />
        <Kpi titulo="Último parte" valor={d.partes[0] ? fmtFecha(d.partes[0].fecha) : '—'} chico />
      </div>

      {(puedeEditar || esSupervisor) && <DondeTrabajan centros={d.centros} equipos={d.equipos} />}

      <section className="card">
        <div className="card-head">
          <h3>Stock actual de cañería</h3>
          <button className="btn small" onClick={() => ir('stock')}>
            Ver movimientos
          </button>
        </div>
        <StockCards stock={d.stock} />
      </section>

      <div className="dash-grid">
        <section className="card">
          <div className="card-head">
            <h3>Partes diarios · últimos 14 días</h3>
            <button className="btn small" onClick={() => ir('parte')}>
              Ver partes
            </button>
          </div>
          <div className="barras">
            {dias.map((x) => (
              <div key={x.iso} className="barra" title={`${fmtFecha(x.iso)}: ${x.n} partes`}>
                <span className="barra-n">{x.n || ''}</span>
                <div className="barra-fill" style={{ height: `${(x.n / maxDia) * 100}%` }} />
                <span className="barra-dia">{x.iso.slice(8, 10)}</span>
              </div>
            ))}
          </div>

          <h4>Este mes por centro de costo</h4>
          {porCentro.length === 0 ? (
            <p className="muted">Todavía no hay partes cargados este mes.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Centro de costo</th>
                    <th>Partes</th>
                    <th>Personas-día</th>
                  </tr>
                </thead>
                <tbody>
                  {porCentro.map((x) => (
                    <tr key={x.c.id}>
                      <td data-label="Centro">{x.c.nombre}</td>
                      <td data-label="Partes">{x.partes}</td>
                      <td data-label="Personas-día">{x.personas}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h3>Últimos partes</h3>
          </div>
          {d.partes.length === 0 ? (
            <p className="muted">No hay partes en los últimos 30 días.</p>
          ) : (
            <ul className="ultimos">
              {d.partes.slice(0, 8).map((p) => (
                <li key={p.id}>
                  <span className="ult-fecha">{fmtFecha(p.fecha)}</span>
                  <span className="ult-txt">
                    <strong>{p.ubicacion || obra(p.obra_id)?.nombre || 'Sin ubicación'}</strong>
                    <small>
                      {p.cliente ? `${p.cliente} · ` : ''}{equipo(p.equipo_id)?.nombre || '—'} · {personasDe([p.id])} personas
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h3>Resumen por equipo</h3>
          <button className="btn small" onClick={() => ir('equipos')}>
            Ver detalle
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Centro de costo</th>
                <th>Equipo</th>
                <th>Personal</th>
                <th>Vehículos</th>
                <th>Herramientas</th>
                <th>EPP</th>
                <th>Accesorios máquinas</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filasEquipos.map((x) => (
                <tr key={x.e.id} className="clickable" onClick={() => setVerEquipo(x.e.id)}>
                  <td data-label="Centro">{x.c?.codigo || '—'}</td>
                  <td data-label="Equipo">
                    <strong>{x.e.nombre}</strong>
                  </td>
                  <td data-label="Personal">{x.personal}</td>
                  <td data-label="Vehículos">{x.vehiculos}</td>
                  <td data-label="Herramientas">{x.herramientas.toLocaleString('es-AR')}</td>
                  <td data-label="EPP">{x.epp.toLocaleString('es-AR')}</td>
                  <td data-label="Accesorios">{x.accesorios.toLocaleString('es-AR')}</td>
                  <td className="acciones">
                    <button className="btn small primary">Ver equipo</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">Herramientas, EPP y accesorios en unidades totales. Tocá un equipo para ver su personal.</p>
      </section>
      {verEquipo && <ResumenEquipo equipoId={verEquipo} onClose={() => setVerEquipo(null)} />}
    </div>
  )
}

function Kpi({ titulo, valor, chico }) {
  return (
    <div className="kpi">
      <span className="kpi-t">{titulo}</span>
      <span className={`kpi-v ${chico ? 'chico' : ''}`}>{valor}</span>
    </div>
  )
}

/** Aviso para administradores cuando el espacio del plan gratuito pasa el 80 %. */
function AvisoEspacio({ ir }) {
  const { uso } = useEspacio()
  const pct = porcentajeEspacio(uso)
  if (pct < 80) return null
  return (
    <div className={`aviso aviso-espacio ${pct >= 90 ? 'rojo' : ''}`}>
      <span>
        <strong>El espacio del sistema está al {Math.round(pct)} %.</strong> Cuando se llene no se van a poder subir fotos ni documentación.
      </span>
      {ir && (
        <button className="btn small" onClick={() => ir('admin')}>
          Ver en Administración → Espacio
        </button>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- ¿Dónde están trabajando? */

// Centros de costo principales, en este orden
const CENTROS_PRINCIPALES = ['H532', 'H510', 'H520', 'H520 IR']
const normCodigo = (c) => String(c || '').toUpperCase().replace(/[\s._-]+/g, '')
const DIAS_SIN_PARTE_ALERTA = 2

function diasDesde(fechaIso) {
  const [y, m, dd] = fechaIso.split('-').map(Number)
  const f = new Date(y, m - 1, dd)
  const h = new Date()
  h.setHours(0, 0, 0, 0)
  return Math.round((h - f) / 864e5)
}

function DondeTrabajan({ centros, equipos }) {
  const [ultimos, setUltimos] = useState(null)
  const principales = CENTROS_PRINCIPALES.map((cod) => ({
    cod,
    c: centros.find((x) => normCodigo(x.codigo) === normCodigo(cod)),
  }))

  useEffect(() => {
    ;(async () => {
      const campos = 'id,fecha,obra_id,ubicacion,cliente,equipo_id,obrador,estado,gps_lat,gps_lng,usuario'
      // Último parte de cada centro (por fecha del parte) y, si fue de obrador, la última obra en la que estuvo
      const ultimo = (c, conObra) => {
        let q = supabase.from('partes_diarios').select(campos).eq('centro_costo_id', c.id)
        if (conObra) q = q.not('obra_id', 'is', null)
        return q.order('fecha', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle()
      }
      const partes = (await Promise.all(principales.map(({ c }) => (c ? ultimo(c) : Promise.resolve({ data: null }))))).map((r) => r.data)
      const previas = (
        await Promise.all(principales.map(({ c }, i) => (c && partes[i]?.obrador ? ultimo(c, true) : Promise.resolve({ data: null }))))
      ).map((r) => r.data)
      const idsObra = [...new Set([...partes, ...previas].filter((p) => p?.obra_id).map((p) => p.obra_id))]
      const { data: obras } = idsObra.length
        ? await supabase.from('obras').select('id,numero,nombre_obra,ubicacion,cliente,maps_url,supervisor_id').in('id', idsObra)
        : { data: [] }
      const idsSup = [...new Set((obras || []).map((o) => o.supervisor_id).filter(Boolean))]
      const { data: sups } = idsSup.length ? await supabase.from('perfiles').select('id,nombre,email').in('id', idsSup) : { data: [] }
      const conObra = (p) => {
        if (!p) return null
        const obra = (obras || []).find((o) => o.id === p.obra_id)
        const sup = obra && (sups || []).find((x) => x.id === obra.supervisor_id)
        return { ...p, obra, supervisor: sup ? sup.nombre || sup.email : null }
      }
      setUltimos(partes.map((p, i) => (p ? { ...conObra(p), previa: conObra(previas[i]) } : null)))
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centros])

  return (
    <section className="card">
      <div className="card-head">
        <h3>¿Dónde están trabajando?</h3>
        <span className="muted small">Según el último parte cargado de cada equipo</span>
      </div>
      <div className="donde-grid">
        {principales.map(({ cod, c }, i) => {
          const p = ultimos?.[i]
          const eq = p && equipos.find((e) => e.id === p.equipo_id)
          const dias = p ? diasDesde(p.fecha) : null
          const cuando = dias === null ? '' : dias <= 0 ? 'Hoy' : dias === 1 ? 'Ayer' : `Hace ${dias} días`
          const viejo = dias !== null && dias >= DIAS_SIN_PARTE_ALERTA
          const maps = p?.obra?.maps_url || (p?.gps_lat != null ? `https://www.google.com/maps?q=${p.gps_lat},${p.gps_lng}` : null)
          return (
            <div key={cod} className={`donde-card ${p?.obrador ? 'obrador' : ''} ${viejo ? 'viejo' : ''}`}>
              <div className="donde-top">
                <span className="donde-cod">{c?.codigo || cod}</span>
                {p && <span className={`donde-cuando ${viejo ? 'viejo' : dias <= 0 ? 'hoy' : ''}`}>{cuando}</span>}
              </div>
              {!c ? (
                <p className="muted small">No hay un centro de costo “{cod}” cargado.</p>
              ) : !ultimos ? (
                <p className="muted small">Cargando…</p>
              ) : !p ? (
                <p className="muted small">Todavía no cargó ningún parte.</p>
              ) : (
                <>
                  {p.obrador ? (
                    <div className="donde-obra">
                      <span className="pill-obrador">OBRADOR</span>
                      {p.previa?.obra ? (
                        <small className="donde-previa">
                          Última obra: <strong>N° {p.previa.obra.numero}</strong>
                          {p.previa.obra.nombre_obra ? ` · ${p.previa.obra.nombre_obra}` : ''} · {p.previa.obra.ubicacion || p.previa.ubicacion}
                          {(p.previa.obra.cliente || p.previa.cliente) && ` · ${p.previa.obra.cliente || p.previa.cliente}`} ({fmtFecha(p.previa.fecha)})
                        </small>
                      ) : (
                        <small className="donde-previa">Sin obras anteriores registradas.</small>
                      )}
                    </div>
                  ) : (
                    <div className="donde-obra">
                      <strong>N° {p.obra?.numero || '—'}</strong>
                      {p.obra?.nombre_obra && <span>{p.obra.nombre_obra}</span>}
                    </div>
                  )}
                  {!p.obrador && (
                    <div className="donde-ubic">
                      📍 {p.obra?.ubicacion || p.ubicacion || 'Sin ubicación'}
                    </div>
                  )}
                  {!p.obrador && (p.obra?.cliente || p.cliente) && (
                    <div className="donde-dato">
                      <span>Cliente</span> {p.obra?.cliente || p.cliente}
                    </div>
                  )}
                  {!p.obrador && (
                    <div className="donde-dato">
                      <span>Supervisor</span> {p.supervisor || <em className="muted">sin asignar</em>}
                    </div>
                  )}
                  <div className="donde-pie">
                    <span>
                      {fmtFecha(p.fecha)}
                      {eq ? ` · ${eq.nombre}` : ''}
                    </span>
                    {maps && !p.obrador && (
                      <a href={maps} target="_blank" rel="noreferrer">
                        Mapa
                      </a>
                    )}
                    <a href={`/?parte=${p.id}`}>Ver parte</a>
                  </div>
                </>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
