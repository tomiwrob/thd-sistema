import { useMemo, useState } from 'react'

const coll = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })
const vacio = (v) => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v))

/** Compara dos valores: números como números, textos alfabéticamente (natural: H52 antes que H510). Vacíos al final. */
export function comparar(a, b) {
  if (vacio(a) && vacio(b)) return 0
  if (vacio(a)) return 1
  if (vacio(b)) return -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (typeof a === 'boolean' || typeof b === 'boolean') return Number(b) - Number(a)
  return coll.compare(String(a), String(b))
}

/**
 * Orden por columna. `valor(fila, clave)` devuelve lo que se compara.
 * Devuelve { ordenadas, orden, cambiar } — cambiar(clave) alterna ascendente / descendente.
 */
export function useOrden(filas, valor) {
  const [orden, setOrden] = useState({ clave: null, dir: 'asc' })
  const ordenadas = useMemo(() => {
    if (!orden.clave) return filas
    const lista = [...filas]
    lista.sort((x, y) => {
      const a = valor(x, orden.clave)
      const b = valor(y, orden.clave)
      // los vacíos siempre quedan al final, en los dos sentidos
      if (vacio(a) !== vacio(b)) return vacio(a) ? 1 : -1
      const r = comparar(a, b)
      return orden.dir === 'asc' ? r : -r
    })
    return lista
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filas, orden])
  const cambiar = (clave) => setOrden((o) => (o.clave === clave ? { clave, dir: o.dir === 'asc' ? 'desc' : 'asc' } : { clave, dir: 'asc' }))
  return { ordenadas, orden, cambiar }
}

/** Encabezado de columna con flecha para ordenar. */
export function ThOrden({ clave, orden, onCambiar, children, ...props }) {
  const activo = orden.clave === clave
  const flecha = activo ? (orden.dir === 'asc' ? '▲' : '▼') : '↕'
  return (
    <th {...props} aria-sort={activo ? (orden.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        className={`th-orden ${activo ? 'activo' : ''}`}
        onClick={() => onCambiar(clave)}
        title={activo ? (orden.dir === 'asc' ? 'Orden ascendente (A→Z, 0→9). Tocá para invertir' : 'Orden descendente (Z→A, 9→0). Tocá para invertir') : 'Ordenar por esta columna'}
      >
        <span>{children}</span>
        <span className="flecha" aria-hidden="true">
          {flecha}
        </span>
      </button>
    </th>
  )
}
