import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

export const MATERIALES = [
  'PEAD PN8 110mm',
  'PEAD PN8 160mm',
  'PEAD PN8 200mm',
  'PEAD PN8 250mm',
  'Rollo tritubo',
]

export const unidadDe = (material) => (material === 'Rollo tritubo' ? 'rollos' : 'caños')

export const hoy = () => {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}

export const fmtFecha = (f) => {
  if (!f) return ''
  const [a, m, d] = String(f).slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

export const nombreCompleto = (p) => (p ? `${p.apellido}, ${p.nombre}` : '')

/** Carga todas las filas de una tabla y permite recargarlas. */
export function useRows(table, { order = 'id', ascending = true, filter } = {}) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const filterKey = JSON.stringify(filter || {})

  const reload = useCallback(async () => {
    setLoading(true)
    let q = supabase.from(table).select('*').order(order, { ascending })
    for (const [k, v] of Object.entries(JSON.parse(filterKey))) q = q.eq(k, v)
    const { data, error } = await q
    if (error) setError(error.message)
    else {
      setError(null)
      setRows(data || [])
    }
    setLoading(false)
  }, [table, order, ascending, filterKey])

  useEffect(() => {
    reload()
  }, [reload])

  return { rows, loading, error, reload }
}

export const opciones = (rows, label) => rows.map((r) => ({ value: r.id, label: label(r) }))

export async function exportarExcel(nombreArchivo, hojas) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  for (const [nombre, filas] of Object.entries(hojas)) {
    const ws = XLSX.utils.json_to_sheet(filas.length ? filas : [{ '': 'Sin datos' }])
    const cols = Object.keys(filas[0] || { '': '' })
    ws['!cols'] = cols.map((c) => ({
      wch: Math.min(60, Math.max(c.length, ...filas.map((f) => String(f[c] ?? '').length)) + 2),
    }))
    XLSX.utils.book_append_sheet(wb, ws, nombre.slice(0, 31))
  }
  XLSX.writeFile(wb, nombreArchivo)
}

/** Achica las fotos antes de subirlas (ahorra datos en obra). */
export async function comprimirImagen(file, max = 1600, calidad = 0.8) {
  if (!file.type.startsWith('image/')) return { blob: file, ext: file.name.split('.').pop() || 'bin' }
  try {
    const bmp = await createImageBitmap(file)
    const escala = Math.min(1, max / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * escala)
    c.height = Math.round(bmp.height * escala)
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', calidad))
    if (blob) return { blob, ext: 'jpg' }
  } catch {
    /* formato no soportado por el navegador: se sube el original */
  }
  return { blob: file, ext: file.name.split('.').pop() || 'jpg' }
}

/** Nombre corto de una obra: "N° 123 · Ubicación" (las obras viejas usan su nombre). */
export const nombreObra = (o) => {
  if (!o) return ''
  const detalle = o.nombre_obra || o.ubicacion
  return o.numero ? `N° ${o.numero}${detalle ? ` · ${detalle}` : ''}` : o.nombre_obra || o.nombre || o.ubicacion || ''
}

/** "2 × PEAD PN8 160mm + 1 × Rollo tritubo" */
export const textoCanos = (conf) =>
  (Array.isArray(conf) ? conf : [])
    .filter((c) => c?.material && Number(c.cantidad) > 0)
    .map((c) => `${Number(c.cantidad)} × ${c.material}`)
    .join(' + ')

/** Días que pasan entre que se finaliza una obra y se borran su documentación y las fotos de sus partes. */
export const DIAS_LIMPIEZA = 30
export const fechaLimpieza = (o) =>
  o?.finalizada_at ? new Date(Date.parse(o.finalizada_at) + DIAS_LIMPIEZA * 864e5).toLocaleDateString('es-AR') : ''

/** Clave para comparar clientes: sin mayúsculas, acentos, espacios, puntos ni guiones (igual que clave_cliente en la base). */
export const claveCliente = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s._\-–—]+/g, '')

/** Formatea un CUIT como 30-12345678-9 (si tiene 11 dígitos). */
export function formatoCuit(v) {
  const d = String(v || '').replace(/\D/g, '')
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : String(v || '').trim()
}
