import { useState } from 'react'
import Vehiculos from './Vehiculos'
import Mantenimiento from './Mantenimiento'
import ChecklistMaquinas from './ChecklistMaquinas'

const leer = (k, def) => {
  try {
    return localStorage.getItem(k) || def
  } catch {
    return def
  }
}
const guardar = (k, v) => {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* sin almacenamiento */
  }
}

export default function Flota({ usuario }) {
  const [cat, setCat] = useState(() => leer('flota-cat', 'vehiculos'))
  const [sub, setSub] = useState(() => leer('flota-sub', 'checklist'))
  const [subMaq, setSubMaq] = useState(() => leer('flota-sub-maq', 'checklist'))
  const elegirSubMaq = (v) => (setSubMaq(v), guardar('flota-sub-maq', v))
  const elegirCat = (v) => (setCat(v), guardar('flota-cat', v))
  const elegirSub = (v) => (setSub(v), guardar('flota-sub', v))

  return (
    <div>
      <div className="tabs-flota">
        <button className={cat === 'vehiculos' ? 'active' : ''} onClick={() => elegirCat('vehiculos')}>
          Vehículos
        </button>
        <button className={cat === 'maquinas' ? 'active' : ''} onClick={() => elegirCat('maquinas')}>
          Máquinas
        </button>
      </div>

      {cat === 'vehiculos' ? (
        <>
          <div className="subtabs">
            <button className={sub === 'checklist' ? 'active' : ''} onClick={() => elegirSub('checklist')}>
              Check list pre uso
            </button>
            <button className={sub === 'mantenimiento' ? 'active' : ''} onClick={() => elegirSub('mantenimiento')}>
              Mantenimiento
            </button>
          </div>
          {sub === 'checklist' ? (
            <Vehiculos usuario={usuario} />
          ) : (
            <Mantenimiento key="vehiculo" categoria="vehiculo" usuario={usuario} />
          )}
        </>
      ) : (
        <>
          <div className="subtabs">
            <button className={subMaq === 'checklist' ? 'active' : ''} onClick={() => elegirSubMaq('checklist')}>
              Check list
            </button>
            <button className={subMaq === 'mantenimiento' ? 'active' : ''} onClick={() => elegirSubMaq('mantenimiento')}>
              Mantenimiento
            </button>
          </div>
          {subMaq === 'checklist' ? (
            <ChecklistMaquinas usuario={usuario} />
          ) : (
            <Mantenimiento key="maquina" categoria="maquina" usuario={usuario} />
          )}
        </>
      )}
    </div>
  )
}
