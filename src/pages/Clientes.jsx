import { Fragment, useEffect, useState } from 'react'
import { traducirError } from '../components/CrudTable'
import { ThOrden, useOrden } from '../components/Orden'
import { supabase } from '../supabase'
import { usePermisos } from '../permisos'
import { claveCliente, exportarExcel, fmtFecha, formatoCuit, hoy } from '../util'
import { CartelObra, estadoObra } from './Obras'

const cuitValido = (v) => !v || String(v).replace(/\D/g, '').length === 11

export default function Clientes() {
  const { puedeEditar } = usePermisos()
  const [clientes, setClientes] = useState([])
  const [obras, setObras] = useState([])
  const [cargando, setCargando] = useState(true)
  const [buscar, setBuscar] = useState('')
  const [nuevo, setNuevo] = useState(null)
  const [editando, setEditando] = useState(null)
  const [abierto, setAbierto] = useState(null)
  const [msg, setMsg] = useState(null)

  async function cargar() {
    setCargando(true)
    const [c, o] = await Promise.all([
      supabase.from('clientes').select('*').order('nombre'),
      supabase.from('obras').select('id,numero,ubicacion,cliente_id,estado,activa,fecha,fecha_fin'),
    ])
    if (c.error) setMsg(c.error.message)
    setClientes(c.data || [])
    setObras(o.data || [])
    setCargando(false)
  }
  useEffect(() => {
    cargar()
  }, [])

  const obrasDe = (id) => obras.filter((o) => o.cliente_id === id)
  const t = claveCliente(buscar)
  const filtrados = clientes.filter((c) => !t || c.clave?.includes(t) || String(c.cuit || '').replace(/\D/g, '').includes(buscar.replace(/\D/g, '') || '#'))
  const { ordenadas: lista, orden, cambiar: cambiarOrden } = useOrden(filtrados, (c, k) =>
    k === 'obras' ? obrasDe(c.id).length : k === 'cuit' ? (c.cuit ? Number(String(c.cuit).replace(/\D/g, '')) : null) : c[k],
  )

  function errorCliente(error) {
    if (/clave_unica/.test(error.message)) return 'Ya existe un cliente con ese nombre (sin contar mayúsculas, acentos, espacios, puntos ni guiones).'
    if (/cuit_unico/.test(error.message)) return 'Ya hay otro cliente con ese CUIT.'
    return traducirError(error)
  }

  async function guardar(fila, id) {
    setMsg(null)
    const nombre = fila.nombre.trim().replace(/\s+/g, ' ')
    if (!nombre) return setMsg('Escribí el nombre del cliente.')
    if (!cuitValido(fila.cuit)) return setMsg('El CUIT tiene que tener 11 números.')
    const datos = {
      nombre,
      cuit: fila.cuit ? formatoCuit(fila.cuit) : null,
      contacto: fila.contacto?.trim() || null,
      celular: fila.celular?.trim() || null,
    }
    const otro = clientes.find((c) => c.clave === claveCliente(nombre) && c.id !== id)
    if (otro) {
      if (!id) return setMsg(`Ya existe: “${otro.nombre}”.`)
      const actual = clientes.find((c) => c.id === id)
      const n = obrasDe(id).length
      if (
        !window.confirm(
          `Ya existe el cliente “${otro.nombre}”. ¿Unir “${actual.nombre}” con “${otro.nombre}”?\n\n${n === 0 ? 'No tiene obras.' : n === 1 ? `Su obra pasa a “${otro.nombre}”.` : `Sus ${n} obras pasan a “${otro.nombre}”.`} “${actual.nombre}” se elimina de la lista.`,
        )
      )
        return
      const up = await supabase.from('obras').update({ cliente: otro.nombre }).eq('cliente_id', id)
      if (up.error) return setMsg(errorCliente(up.error))
      const completar = {}
      if (datos.cuit && !otro.cuit) completar.cuit = datos.cuit
      if (datos.contacto && !otro.contacto) completar.contacto = datos.contacto
      if (datos.celular && !otro.celular) completar.celular = datos.celular
      if (Object.keys(completar).length) await supabase.from('clientes').update(completar).eq('id', otro.id)
      await supabase.from('visitas_obra').update({ cliente: otro.nombre }).eq('cliente_id', id)
      const del = await supabase.from('clientes').delete().eq('id', id)
      if (del.error) return setMsg(errorCliente(del.error))
      setEditando(null)
      return cargar()
    }
    const { error } = id ? await supabase.from('clientes').update(datos).eq('id', id) : await supabase.from('clientes').insert(datos)
    if (error) return setMsg(errorCliente(error))
    setNuevo(null)
    setEditando(null)
    cargar()
  }

  async function borrar(c) {
    if (obrasDe(c.id).length) return setMsg(`“${c.nombre}” tiene obras: no se puede borrar. Si está repetido, editalo con el nombre del otro para unirlos.`)
    if (!window.confirm(`¿Borrar el cliente “${c.nombre}”?`)) return
    const { error } = await supabase.from('clientes').delete().eq('id', c.id)
    if (error) return setMsg(errorCliente(error))
    cargar()
  }

  function exportar() {
    exportarExcel(`Clientes_${hoy()}.xlsx`, {
      Clientes: lista.map((c) => ({
        Cliente: c.nombre,
        CUIT: c.cuit || '',
        'Persona de contacto': c.contacto || '',
        'Número de contacto': c.celular || '',
        Obras: obrasDe(c.id).length,
        Activas: obrasDe(c.id).filter((o) => estadoObra(o) === 'activa').length,
        'A realizar': obrasDe(c.id).filter((o) => estadoObra(o) === 'a_realizar').length,
        Finalizadas: obrasDe(c.id).filter((o) => estadoObra(o) === 'finalizada').length,
      })),
    })
  }

  return (
    <section className="card">
      <div className="card-head">
        <h3>Clientes</h3>
        <div className="row-gap">
          <button className="btn ghost" onClick={exportar} disabled={!lista.length}>
            ⬇ Excel
          </button>
          {puedeEditar && !nuevo && (
            <button className="btn primary" onClick={() => (setNuevo({ nombre: '', cuit: '', contacto: '', celular: '' }), setMsg(null))}>
              + Agregar
            </button>
          )}
        </div>
      </div>
      <p className="muted small">
        Se usan para autocompletar el cliente de las obras. Los clientes nuevos se agregan solos al guardar una obra. Dos nombres son el mismo cliente si
        coinciden sin contar mayúsculas, acentos, espacios, puntos ni guiones.
      </p>

      {nuevo && (
        <FilaForm
          inicial={nuevo}
          clientes={clientes}
          onGuardar={(f) => guardar(f)}
          onCancelar={() => (setNuevo(null), setMsg(null))}
          textoGuardar="Agregar cliente"
        />
      )}

      <div className="filtros">
        <label>
          <span>Buscar</span>
          <input type="search" placeholder="Nombre o CUIT…" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        </label>
      </div>
      {msg && <p className="error">{msg}</p>}

      {cargando ? (
        <p className="muted">Cargando…</p>
      ) : !lista.length ? (
        <p className="muted">{clientes.length ? 'Ningún cliente coincide con la búsqueda.' : 'Todavía no hay clientes.'}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <ThOrden clave="nombre" orden={orden} onCambiar={cambiarOrden}>
                  Cliente
                </ThOrden>
                <ThOrden clave="cuit" orden={orden} onCambiar={cambiarOrden}>
                  CUIT
                </ThOrden>
                <ThOrden clave="contacto" orden={orden} onCambiar={cambiarOrden}>
                  Persona de contacto
                </ThOrden>
                <ThOrden clave="celular" orden={orden} onCambiar={cambiarOrden}>
                  Número de contacto
                </ThOrden>
                <ThOrden clave="obras" orden={orden} onCambiar={cambiarOrden}>
                  Obras
                </ThOrden>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => {
                const os = obrasDe(c.id)
                if (editando === c.id)
                  return (
                    <tr key={c.id} className="fila-edicion">
                      <td colSpan={6}>
                        <FilaForm
                          inicial={{ nombre: c.nombre, cuit: c.cuit || '', contacto: c.contacto || '', celular: c.celular || '' }}
                          clientes={clientes.filter((x) => x.id !== c.id)}
                          onGuardar={(f) => guardar(f, c.id)}
                          onCancelar={() => (setEditando(null), setMsg(null))}
                          textoGuardar="Guardar"
                        />
                      </td>
                    </tr>
                  )
                return (
                  <Fragment key={c.id}>
                    <tr>
                      <td data-label="Cliente">
                        <strong>{c.nombre}</strong>
                      </td>
                      <td data-label="CUIT">{c.cuit || <span className="muted">—</span>}</td>
                      <td data-label="Persona de contacto">{c.contacto || <span className="muted">—</span>}</td>
                      <td data-label="Número de contacto">
                        {c.celular ? (
                          <a className="link-maps" href={`tel:${String(c.celular).replace(/[^\d+]/g, '')}`}>
                            📞 {c.celular}
                          </a>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td data-label="Obras">
                        {os.length ? (
                          <button className="btn small ghost" onClick={() => setAbierto(abierto === c.id ? null : c.id)}>
                            {abierto === c.id ? '▾' : '▸'} {os.length} obra{os.length > 1 ? 's' : ''}
                            {os.some((o) => estadoObra(o) === 'activa') && ` · ${os.filter((o) => estadoObra(o) === 'activa').length} activa${os.filter((o) => estadoObra(o) === 'activa').length > 1 ? 's' : ''}`}
                          </button>
                        ) : (
                          <span className="muted">Sin obras</span>
                        )}
                      </td>
                      <td className="acciones">
                        {puedeEditar && (
                          <>
                            <button className="btn small ghost" onClick={() => (setEditando(c.id), setMsg(null))}>
                              Editar
                            </button>
                            <button className="btn small danger" onClick={() => borrar(c)}>
                              Borrar
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                    {abierto === c.id && (
                      <tr className="fila-detalle">
                        <td colSpan={6}>
                          <ul className="obras-cliente">
                            {os
                              .slice()
                              .sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')))
                              .map((o) => (
                                <li key={o.id}>
                                  <CartelObra obra={o} />
                                  <strong>N° {o.numero || '—'}</strong>
                                  <span>{o.ubicacion}</span>
                                  <span className="muted">
                                    {o.fecha ? `Inicio ${fmtFecha(o.fecha)}` : ''}
                                    {o.fecha_fin ? ` · Fin est. ${fmtFecha(o.fecha_fin)}` : ''}
                                  </span>
                                </li>
                              ))}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function FilaForm({ inicial, clientes, onGuardar, onCancelar, textoGuardar }) {
  const [f, setF] = useState(inicial)
  const [guardando, setGuardando] = useState(false)
  const igual = clientes.find((c) => claveCliente(f.nombre) && c.clave === claveCliente(f.nombre))
  return (
    <form
      className="form-inline-cliente"
      onSubmit={async (e) => {
        e.preventDefault()
        setGuardando(true)
        await onGuardar(f)
        setGuardando(false)
      }}
    >
      <label>
        <span>Nombre *</span>
        <input autoFocus required value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
        {igual && <small className="aviso-cliente">Coincide con “{igual.nombre}”</small>}
      </label>
      <label>
        <span>CUIT</span>
        <input
          value={f.cuit}
          inputMode="numeric"
          placeholder="30-12345678-9"
          onChange={(e) => setF({ ...f, cuit: e.target.value })}
          onBlur={(e) => setF({ ...f, cuit: formatoCuit(e.target.value) })}
        />
      </label>
      <label>
        <span>Persona de contacto</span>
        <input value={f.contacto || ''} placeholder="Nombre y apellido" onChange={(e) => setF({ ...f, contacto: e.target.value })} />
      </label>
      <label>
        <span>Número de contacto</span>
        <input type="tel" inputMode="tel" value={f.celular || ''} placeholder="11 5555-0101" onChange={(e) => setF({ ...f, celular: e.target.value })} />
      </label>
      <div className="row-gap">
        <button className="btn primary" disabled={guardando}>
          {textoGuardar}
        </button>
        <button type="button" className="btn ghost" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
