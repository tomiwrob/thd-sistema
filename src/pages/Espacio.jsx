import { useEffect, useState } from 'react'
import { supabase } from '../supabase'

export const LIMITE_ARCHIVOS = 1024 * 1024 * 1024 // 1 GB (plan gratuito de Supabase)
export const LIMITE_BASE = 500 * 1024 * 1024 // 500 MB
const CARPETAS = {
  partes: 'Fotos de partes diarios',
  obras: 'Documentación de obras',
}

export function fmtBytes(b) {
  if (b < 1024 * 1024) return `${Math.max(0, Math.round(b / 1024))} KB`
  if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toLocaleString('es-AR', { maximumFractionDigits: 1 })} MB`
  return `${(b / 1024 / 1024 / 1024).toLocaleString('es-AR', { maximumFractionDigits: 2 })} GB`
}

/** Uso del espacio: { archivos_bytes, base_bytes, por_carpeta, ... } o null */
export function useEspacio() {
  const [uso, setUso] = useState(null)
  const [error, setError] = useState(null)
  async function cargar() {
    const { data, error } = await supabase.rpc('uso_almacenamiento')
    if (error) setError(error.message)
    else setUso(data)
  }
  useEffect(() => {
    cargar()
  }, [])
  return { uso, error, recargar: cargar }
}

export const porcentajeEspacio = (uso) =>
  uso ? Math.max((uso.archivos_bytes / LIMITE_ARCHIVOS) * 100, (uso.base_bytes / LIMITE_BASE) * 100) : 0

function Barra({ titulo, usado, limite, detalle }) {
  const pct = Math.min(100, (usado / limite) * 100)
  const nivel = pct >= 90 ? 'rojo' : pct >= 80 ? 'amarillo' : 'ok'
  return (
    <div className="espacio-barra">
      <div className="espacio-titulo">
        <strong>{titulo}</strong>
        <span>
          <b className={`espacio-pct ${nivel}`}>{pct.toLocaleString('es-AR', { maximumFractionDigits: 1 })} %</b> · {fmtBytes(usado)} de {fmtBytes(limite)}
        </span>
      </div>
      <div className="espacio-track">
        <div className={`espacio-fill ${nivel}`} style={{ width: `${Math.max(pct, 0.5)}%` }} />
        <div className="espacio-marca" style={{ left: '80%' }} title="80 %: aviso por mail" />
      </div>
      {detalle}
    </div>
  )
}

export default function Espacio() {
  const { uso, error, recargar } = useEspacio()
  if (error)
    return (
      <section className="card">
        <p className="error">
          No se pudo leer el espacio usado: {error}. Si todavía no lo hiciste, corré en Supabase la actualización “020_uso_almacenamiento.sql”.
        </p>
      </section>
    )
  if (!uso) return <p className="muted">Cargando…</p>
  const pct = porcentajeEspacio(uso)
  return (
    <section className="card">
      <div className="card-head">
        <h3>Espacio usado</h3>
        <button className="btn ghost small" onClick={recargar}>
          Actualizar
        </button>
      </div>
      <p className="muted small">
        Límites del plan gratuito de Supabase. Cuando algo pasa el 80 %, los administradores reciben un mail (se revisa todas las mañanas).
      </p>
      {pct >= 80 && (
        <div className="aviso">
          <strong>El espacio está al {Math.round(pct)} %.</strong> Para liberar: finalizá las obras terminadas (a los 30 días se borran solas las fotos de
          sus partes), borrá la documentación de obras finalizadas que ya no necesiten, o pasá Supabase al plan Pro (100 GB).
        </div>
      )}
      <Barra
        titulo="Fotos y archivos"
        usado={uso.archivos_bytes}
        limite={LIMITE_ARCHIVOS}
        detalle={
          <ul className="espacio-detalle">
            {(uso.por_carpeta || []).map((c) => (
              <li key={c.carpeta}>
                <span>{CARPETAS[c.carpeta] || 'Otros archivos'}</span>
                <span className="muted">
                  {fmtBytes(c.bytes)} · {Number(c.cantidad).toLocaleString('es-AR')} archivo{Number(c.cantidad) === 1 ? '' : 's'}
                </span>
              </li>
            ))}
          </ul>
        }
      />
      <Barra
        titulo="Base de datos"
        usado={uso.base_bytes}
        limite={LIMITE_BASE}
        detalle={<p className="muted small">Partes, obras, stock, personal y el resto de los datos (sin las fotos). Crece muy despacio.</p>}
      />
    </section>
  )
}
