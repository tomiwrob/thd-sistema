// Ropa de trabajo y EPP: talles, renovaciones y utilidades comunes

export const TALLES = {
  letras: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'],
  pantalon: Array.from({ length: 12 }, (_, i) => String(38 + i * 2)), // 38 a 60
  calzado: Array.from({ length: 12 }, (_, i) => String(35 + i)), // 35 a 46
  unico: ['Único'],
}
export const TIPOS_TALLE = {
  letras: 'Letras (XS a XXXL)',
  pantalon: 'Pantalón (38 a 60)',
  calzado: 'Calzado (35 a 46)',
  unico: 'Talle único',
}
// Qué talle guardado de la persona se usa para cada tipo de talle
export const CAMPO_TALLE = { letras: 'talle_superior', pantalon: 'talle_pantalon', calzado: 'talle_calzado' }

export const tallesDe = (producto) => TALLES[producto?.tipo_talle] || TALLES.unico
export const ordenTalle = (producto, talle) => {
  const i = tallesDe(producto).indexOf(talle)
  return i < 0 ? 999 : i
}
export const talleSugerido = (producto, persona) => {
  if (!producto) return ''
  if (producto.tipo_talle === 'unico') return 'Único'
  return persona?.[CAMPO_TALLE[producto.tipo_talle]] || ''
}
export const nombreProducto = (p) => (p ? [p.nombre, p.tipo_modelo].filter(Boolean).join(' · ') : '')

/** DNI a partir del CUIL (20-12345678-9 → 12345678). */
export const dniDeCuil = (cuil) => {
  const d = String(cuil || '').replace(/\D/g, '')
  return d.length === 11 ? d.slice(2, 10) : ''
}

export function sumarMeses(fechaIso, meses) {
  const d = new Date(`${fechaIso}T12:00:00`)
  d.setMonth(d.getMonth() + meses)
  return d.toISOString().slice(0, 10)
}

/**
 * Estado de renovación de una persona para un producto con renovación.
 * entregas: movimientos tipo entrega de esa persona y producto.
 */
export function estadoRenovacion(producto, entregas, hoyIso) {
  if (!producto?.renovacion_meses) return null
  const ultima = entregas.reduce((m, e) => (!m || e.fecha > m ? e.fecha : m), null)
  if (!ultima) return { estado: 'nunca', ultima: null, proxima: null }
  const proxima = sumarMeses(ultima, producto.renovacion_meses)
  const en30 = sumarMeses(hoyIso, 1)
  return { estado: proxima <= hoyIso ? 'vencida' : proxima <= en30 ? 'proxima' : 'ok', ultima, proxima }
}
export const ESTADOS_RENOVACION = {
  vencida: { label: 'Le toca', clase: 'egreso' },
  nunca: { label: 'Sin entregas', clase: 'pend' },
  proxima: { label: 'Próximo mes', clase: 'pend' },
  ok: { label: 'Al día', clase: 'ingreso' },
}
