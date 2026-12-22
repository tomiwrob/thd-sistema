import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { ThOrden, useOrden } from '../components/Orden'
import { usePermisos } from '../permisos'

export default function Usuarios() {
  const { userId } = usePermisos()
  const [rows, setRows] = useState([])
  const [cargando, setCargando] = useState(true)
  const [msg, setMsg] = useState(null)
  const [guardando, setGuardando] = useState(null)
  const [gestores, setGestores] = useState(null) // emails que gestionan el check list de vehículos
  const [centros, setCentros] = useState([])
  const [asignados, setAsignados] = useState(null) // [{ perfil_id, centro_costo_id }]

  async function cargar() {
    setCargando(true)
    const { data, error } = await supabase.from('perfiles').select('*').order('rol').order('email')
    if (error) setMsg(error.message)
    setRows(data || [])
    setCargando(false)
  }

  useEffect(() => {
    cargar()
    supabase
      .from('gestores_checklist')
      .select('email')
      .then(({ data, error }) => setGestores(error ? null : (data || []).map((g) => g.email.toLowerCase())))
    supabase
      .from('centros_costo')
      .select('id,codigo,nombre')
      .order('codigo')
      .then(({ data }) => setCentros(data || []))
    supabase
      .from('perfil_centros')
      .select('perfil_id,centro_costo_id')
      .then(({ data, error }) => setAsignados(error ? null : data || []))
  }, [])

  const tieneCentro = (p, c) => asignados?.some((a) => a.perfil_id === p.id && a.centro_costo_id === c.id)
  async function cambiarCentro(p, c) {
    setGuardando(p.id)
    setMsg(null)
    const tiene = tieneCentro(p, c)
    const { error } = tiene
      ? await supabase.from('perfil_centros').delete().eq('perfil_id', p.id).eq('centro_costo_id', c.id)
      : await supabase.from('perfil_centros').insert({ perfil_id: p.id, centro_costo_id: c.id })
    setGuardando(null)
    if (error) return setMsg(error.message)
    setAsignados((a) =>
      tiene ? a.filter((x) => !(x.perfil_id === p.id && x.centro_costo_id === c.id)) : [...a, { perfil_id: p.id, centro_costo_id: c.id }],
    )
  }

  const esGestor = (p) => gestores?.includes((p.email || '').toLowerCase())
  async function cambiarGestor(p) {
    const email = (p.email || '').toLowerCase()
    setGuardando(p.id)
    setMsg(null)
    const { error } = esGestor(p)
      ? await supabase.from('gestores_checklist').delete().ilike('email', email)
      : await supabase.from('gestores_checklist').insert({ email })
    setGuardando(null)
    if (error) return setMsg(error.message)
    setGestores((g) => (esGestor(p) ? g.filter((x) => x !== email) : [...g, email]))
  }

  async function cambiar(p, cambios) {
    setGuardando(p.id)
    setMsg(null)
    const { error } = await supabase.from('perfiles').update(cambios).eq('id', p.id)
    setGuardando(null)
    if (error)
      return setMsg(
        /todas_las_obras/.test(error.message)
          ? 'Falta correr en Supabase la actualización 025 (jefes que cargan en todas las obras). Hasta entonces esta opción no se guarda.'
          : error.message,
      )
    setRows((rs) => rs.map((r) => (r.id === p.id ? { ...r, ...cambios } : r)))
    window.dispatchEvent(new Event('perfiles-cambiaron'))
  }

  const editores = rows.filter((r) => r.rol === 'editor').length
  const jefes = rows.filter((r) => r.rol === 'jefe_obra').length
  const supervisores = rows.filter((r) => r.rol === 'supervisor').length
  const pendientes = rows.filter((r) => r.rol === 'pendiente')
  const orden = { pendiente: 0, editor: 1, supervisor: 2, jefe_obra: 3 }
  const base = [...rows].sort((a, b) => (orden[a.rol] ?? 3) - (orden[b.rol] ?? 3) || (a.email || '').localeCompare(b.email || ''))
  const nombresRol = { editor: 'Puede editar todo', supervisor: 'Supervisor', jefe_obra: 'Jefe de obra', pendiente: 'Sin acceso' }
  const { ordenadas: lista, orden: ordenCol, cambiar: cambiarOrden } = useOrden(base, (p, k) => (k === 'rol' ? nombresRol[p.rol] || p.rol : p[k]))

  return (
    <section className="card">
      <div className="card-head">
        <h3>Usuarios y permisos</h3>
        <span className="muted small">
          {editores} pueden editar todo · {supervisores} supervisores · {jefes} jefes de obra · {pendientes.length} pendientes
        </span>
      </div>
      <p className="muted small" style={{ marginTop: 0 }}>
        <strong>Puede editar todo:</strong> carga, modifica y borra cualquier dato. <strong>Jefe de obra:</strong> carga
        partes diarios con sus fotos y ve el resto sin modificarlo. <strong>Supervisor:</strong> además de cargar partes, confirma u observa los partes de las obras que tiene asignadas en “Obras”. <strong>Sin acceso:</strong> cuentas nuevas creadas
        desde la pantalla de ingreso, que todavía no ven nada hasta que las apruebes. <strong>Centros de costo:</strong> tocá los centros de cada jefe de obra; solo va a ver y cargar los partes de esos centros (puede tener más de uno). <strong>Carga en todas las obras:</strong> para equipos sin obra fija (por ejemplo Obra civil): ese jefe elige cualquier obra activa y el parte queda en el centro de costo de su equipo. <strong>Check list vehículos:</strong> quién puede editar, borrar y bajar el Excel de los check lists (cargarlos pueden todos).
      </p>
      {pendientes.length > 0 && (
        <p className="aviso">
          {pendientes.length === 1 ? 'Hay 1 cuenta nueva' : `Hay ${pendientes.length} cuentas nuevas`} esperando
          aprobación. Elegí “Jefe de obra”, “Supervisor” o “Puede editar todo” para darles acceso.
        </p>
      )}
      {msg && <p className="error">{msg}</p>}
      {cargando ? (
        <p className="muted">Cargando…</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <ThOrden clave="email" orden={ordenCol} onCambiar={cambiarOrden}>
                  Email
                </ThOrden>
                <ThOrden clave="nombre" orden={ordenCol} onCambiar={cambiarOrden}>
                  Nombre
                </ThOrden>
                <ThOrden clave="rol" orden={ordenCol} onCambiar={cambiarOrden}>
                  Permiso
                </ThOrden>
                {asignados && <th title="Los jefes de obra ven y cargan solo los partes de estos centros de costo">Centros de costo (jefes)</th>}
                {gestores && <th title="Puede editar, borrar y bajar el Excel del check list de vehículos">Check list vehículos</th>}
              </tr>
            </thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.id} className={p.rol === 'pendiente' ? 'fila-pendiente' : ''}>
                  <td data-label="Email">
                    {p.email} {p.id === userId && <span className="pill tu">vos</span>}
                  </td>
                  <td data-label="Nombre">
                    <input
                      className="input-tabla"
                      defaultValue={p.nombre || ''}
                      placeholder="Ej.: Jefe de obra H510"
                      onBlur={(e) => e.target.value !== (p.nombre || '') && cambiar(p, { nombre: e.target.value || null })}
                    />
                  </td>
                  <td data-label="Permiso">
                    <div className="toggle rol">
                      <button
                        type="button"
                        className={p.rol === 'editor' ? 'on in' : ''}
                        disabled={guardando === p.id || p.id === userId}
                        onClick={() => cambiar(p, { rol: 'editor' })}
                      >
                        Puede editar todo
                      </button>
                      <button
                        type="button"
                        className={p.rol === 'jefe_obra' ? 'on lector' : ''}
                        disabled={guardando === p.id || p.id === userId}
                        title={p.id === userId ? 'No podés quitarte tu propio permiso' : ''}
                        onClick={() => cambiar(p, { rol: 'jefe_obra' })}
                      >
                        Jefe de obra
                      </button>
                      <button
                        type="button"
                        className={p.rol === 'supervisor' ? 'on in' : ''}
                        disabled={guardando === p.id || p.id === userId}
                        title="Carga partes y confirma los de sus obras"
                        onClick={() => cambiar(p, { rol: 'supervisor' })}
                      >
                        Supervisor
                      </button>
                      <button
                        type="button"
                        className={p.rol === 'pendiente' ? 'on pend' : ''}
                        disabled={guardando === p.id || p.id === userId}
                        title="Sin acceso hasta que se apruebe"
                        onClick={() => cambiar(p, { rol: 'pendiente' })}
                      >
                        Sin acceso
                      </button>
                    </div>
                  </td>
                  {asignados && (
                    <td data-label="Centros de costo">
                      {p.rol === 'jefe_obra' ? (
                        <div className="centros-chips">
                          {centros.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              title={c.nombre}
                              className={`centro-chip ${tieneCentro(p, c) ? 'on' : ''}`}
                              disabled={guardando === p.id}
                              onClick={() => cambiarCentro(p, c)}
                            >
                              {c.codigo}
                            </button>
                          ))}
                          {!asignados.some((a) => a.perfil_id === p.id) && <span className="sin-centro">Sin asignar: ve solo sus partes</span>}
                        </div>
                      ) : null}
                      {p.rol === 'jefe_obra' ? (
                        <label className="check todas-obras" title="Para equipos sin obra fija (por ejemplo Obra civil): puede cargar partes en cualquier obra activa">
                          <input
                            type="checkbox"
                            checked={!!p.todas_las_obras}
                            disabled={guardando === p.id}
                            onChange={() => cambiar(p, { todas_las_obras: !p.todas_las_obras })}
                          />
                          <span>Carga en todas las obras</span>
                        </label>
                      ) : (
                        <span className="muted small">{p.rol === 'pendiente' ? '—' : 'Ve todos los partes'}</span>
                      )}
                    </td>
                  )}
                  {gestores && (
                    <td data-label="Check list vehículos">
                      <label className="check gestor">
                        <input type="checkbox" checked={esGestor(p)} disabled={guardando === p.id} onChange={() => cambiarGestor(p)} />
                        <span>Edita y baja Excel</span>
                      </label>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
