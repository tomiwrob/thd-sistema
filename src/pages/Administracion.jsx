import { useState } from 'react'
import CrudTable from '../components/CrudTable'
import ResumenEquipo from '../components/ResumenEquipo'
import Usuarios from './Usuarios'
import { TALLES } from '../ropa'
import Clientes from './Clientes'
import Espacio from './Espacio'
import { usePuedeEditar } from '../permisos'
import { opciones, useRows, fmtFecha, hoy } from '../util'

// Vencimiento de VTV con aviso: rojo si está vencida, naranja si vence en 30 días o menos
function mostrarVtv(v) {
  const dias = Math.round((Date.parse(v) - Date.parse(hoy())) / 864e5)
  const txt = fmtFecha(v)
  if (dias < 0) return <span className="vtv vencida" title="VTV vencida">{txt} · vencida</span>
  if (dias <= 30) return <span className="vtv proxima" title="Vence en 30 días o menos">{txt} · vence en {dias} día{dias === 1 ? '' : 's'}</span>
  return txt
}

const SECCIONES = ['Centros de costo', 'Equipos', 'Personal', 'Vehículos', 'Máquinas', 'Clientes']

export default function Administracion() {
  const puedeEditar = usePuedeEditar()
  const secciones = puedeEditar ? [...SECCIONES, 'Usuarios', 'Espacio'] : SECCIONES
  const [sec, setSec] = useState(SECCIONES[0])
  const [verEquipo, setVerEquipo] = useState(null)
  const centros = useRows('centros_costo', { order: 'codigo' })
  const equipos = useRows('equipos', { order: 'nombre' })
  const personal = useRows('personal', { order: 'apellido' })

  const optCentros = opciones(centros.rows, (c) => `${c.codigo} · ${c.nombre}`)
  const optEquipos = opciones(equipos.rows, (e) => {
    const c = centros.rows.find((x) => x.id === e.centro_costo_id)
    return c ? `${e.nombre} (${c.codigo})` : e.nombre
  })

  // Choferes: todo el personal, primero los que tienen la función "Chofer"
  const esChofer = (p) => /chofer/i.test(p.funcion || '')
  const optChoferes = [...personal.rows]
    .sort((a, b) => esChofer(b) - esChofer(a) || `${a.apellido} ${a.nombre}`.localeCompare(`${b.apellido} ${b.nombre}`))
    .map((p) => {
      const e = equipos.rows.find((x) => x.id === p.equipo_id)
      return {
        value: p.id,
        label: `${p.apellido}, ${p.nombre}${p.funcion ? ` · ${p.funcion}` : ''}${e ? ` (${e.nombre})` : ''}`,
        corto: `${p.apellido}, ${p.nombre}`,
      }
    })

  const centroDe = (id) => {
    const c = centros.rows.find((x) => x.id === id)
    return c ? `${c.codigo} ${c.nombre}` : ''
  }
  const equipoDe = (id) => equipos.rows.find((x) => x.id === id)?.nombre || ''
  const personaDe = (id) => {
    const p = personal.rows.find((x) => x.id === id)
    return p ? `${p.apellido} ${p.nombre} ${p.nombre} ${p.apellido}` : ''
  }

  return (
    <div>
      <p className="intro">
        Acá se carga la estructura de la empresa: centros de costo, sus equipos y el personal, vehículos y máquinas de
        cada equipo. Estos datos se usan en el resto del sistema.
      </p>
      <div className="subtabs">
        {secciones.map((s) => (
          <button key={s} className={s === sec ? 'active' : ''} onClick={() => setSec(s)}>
            {s}
          </button>
        ))}
      </div>

      {sec === 'Usuarios' && puedeEditar && <Usuarios />}
      {sec === 'Clientes' && <Clientes />}
      {sec === 'Espacio' && puedeEditar && <Espacio />}

      {sec === 'Centros de costo' && (
        <CrudTable
          title="Centros de costo"
          table="centros_costo"
          order="codigo"
          buscar={{ placeholder: 'Buscar por código o nombre…', texto: (r) => `${r.codigo} ${r.nombre}` }}
          onChange={centros.reload}
          fields={[
            { key: 'codigo', label: 'Código', required: true },
            { key: 'nombre', label: 'Nombre', required: true },
          ]}
        />
      )}

      {sec === 'Equipos' && (
        <CrudTable
          title="Equipos"
          table="equipos"
          order="nombre"
          buscar={{ placeholder: 'Buscar equipo o centro de costo…', texto: (r) => `${r.nombre} ${centroDe(r.centro_costo_id)}` }}
          onChange={equipos.reload}
          onVer={(e) => setVerEquipo(e.id)}
          verLabel="Ver personal"
          empty="Primero creá un centro de costo y después sus equipos."
          fields={[
            { key: 'nombre', label: 'Nombre del equipo', required: true },
            { key: 'centro_costo_id', label: 'Centro de costo', type: 'select', options: optCentros, required: true },
          ]}
        />
      )}
      {verEquipo && <ResumenEquipo equipoId={verEquipo} onClose={() => setVerEquipo(null)} />}

      {sec === 'Personal' && (
        <CrudTable
          title="Personal"
          table="personal"
          order="apellido"
          buscar={{
            placeholder: 'Buscar por nombre, apellido o CUIL…',
            texto: (r) => `${r.apellido} ${r.nombre} | ${r.nombre} ${r.apellido} | ${r.cuil || ''} | ${r.funcion || ''} | ${equipoDe(r.equipo_id)}`,
          }}
          onChange={personal.reload}
          fields={[
            { key: 'apellido', label: 'Apellido', required: true },
            { key: 'nombre', label: 'Nombre', required: true },
            { key: 'cuil', label: 'CUIL' },
            { key: 'funcion', label: 'Función' },
            { key: 'equipo_id', label: 'Equipo', type: 'select', options: optEquipos },
            { key: 'talle_superior', label: 'Talle remera / camisa', hideInList: true, type: 'select', options: TALLES.letras.map((t) => ({ value: t, label: t })) },
            { key: 'talle_pantalon', label: 'Talle pantalón', hideInList: true, type: 'select', options: TALLES.pantalon.map((t) => ({ value: t, label: t })) },
            { key: 'talle_calzado', label: 'Talle calzado', hideInList: true, type: 'select', options: TALLES.calzado.map((t) => ({ value: t, label: t })) },
          ]}
        />
      )}

      {sec === 'Vehículos' && (
        <CrudTable
          title="Vehículos"
          table="vehiculos"
          order="marca"
          buscar={{
            placeholder: 'Buscar por patente, marca, modelo o chofer…',
            texto: (r) => `${r.patente || ''} | ${r.marca || ''} ${r.modelo || ''} | ${personaDe(r.chofer_id)} | ${equipoDe(r.equipo_id)}`,
          }}
          fields={[
            { key: 'marca', label: 'Marca', required: true },
            { key: 'modelo', label: 'Modelo' },
            { key: 'patente', label: 'Patente' },
            { key: 'equipo_id', label: 'Equipo', type: 'select', options: optEquipos },
            { key: 'chofer_id', label: 'Chofer', type: 'select', options: optChoferes },
            { key: 'vtv_vencimiento', label: 'Vencimiento VTV', type: 'date', mostrar: mostrarVtv },
          ]}
        />
      )}

      {sec === 'Máquinas' && (
        <CrudTable
          title="Máquinas"
          table="maquinas"
          order="descripcion"
          buscar={{ placeholder: 'Buscar máquina, n° de serie o equipo…', texto: (r) => `${r.descripcion} | ${r.identificacion || ''} | ${equipoDe(r.equipo_id)}` }}
          fields={[
            { key: 'descripcion', label: 'Máquina', required: true },
            { key: 'identificacion', label: 'N° interno / serie' },
            { key: 'equipo_id', label: 'Equipo', type: 'select', options: optEquipos },
          ]}
        />
      )}
    </div>
  )
}
