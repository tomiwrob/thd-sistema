// Función de Vercel: avisa por mail a todos los administradores cuando un supervisor completa una visita de obra.
import { createClient } from '@supabase/supabase-js'
import { conExtra, emailValido, enviarA, esc, fila, plantilla } from './_correo.js'

const CRUCES = { arroyo: 'Arroyo', calle: 'Calle', ruta: 'Ruta', autopista: 'Autopista', ffcc: 'FFCC' }
const ARCHIVOS = { proyecto: 'Proyecto', pozo_ataque: 'Pozo de ataque', pozo_salida: 'Pozo de salida' }

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' })
  const { GMAIL_USER, GMAIL_APP_PASSWORD, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY } = process.env
  if (!GMAIL_USER || !GMAIL_APP_PASSWORD) return res.status(200).json({ enviado: false, motivo: 'Faltan GMAIL_USER / GMAIL_APP_PASSWORD en Vercel' })

  const token = (req.headers.authorization || '').replace(/^Bearer /, '')
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  const visitaId = Number(body.visita_id)
  if (!token || !visitaId) return res.status(400).json({ error: 'Falta el usuario o la visita' })

  // Se consulta con el usuario que completó la visita: la base de datos aplica sus permisos.
  const sb = createClient(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  })
  const { data: u, error: eu } = await sb.auth.getUser(token)
  if (eu || !u?.user) return res.status(401).json({ error: 'Sesión inválida' })

  const { data: v, error: ev } = await sb.from('visitas_obra').select('*').eq('id', visitaId).single()
  if (ev || !v) return res.status(404).json({ error: 'Visita no encontrada' })
  if (v.estado !== 'completada') return res.status(200).json({ enviado: false, motivo: 'La visita todavía no está completada' })

  const [archivos, editores] = await Promise.all([
    sb.from('visita_archivos').select('tipo').eq('visita_id', visitaId),
    sb.from('perfiles').select('email').eq('rol', 'editor'),
  ])
  const para = conExtra([...new Set((editores.data || []).map((e) => (e.email || '').toLowerCase()))].filter(emailValido))
  if (!para.length) return res.status(200).json({ enviado: false, motivo: 'No hay administradores a quien avisar' })

  const cuenta = (t) => (archivos.data || []).filter((a) => a.tipo === t).length
  const canos = (Array.isArray(v.configuracion_canos) ? v.configuracion_canos : []).map((c) => `${c.cantidad} × ${c.material}`)
  const largo = v.largo_m != null ? `${Number(v.largo_m).toLocaleString('es-AR')} m` : ''
  const appUrl = `https://${req.headers['x-forwarded-host'] || req.headers.host}`
  const link = `${appUrl}/?visita=${visitaId}`
  const maps = v.maps_url ? `<a href="${esc(v.maps_url)}" style="color:#1c3867">Ver en Google Maps</a>` : ''

  const html = plantilla(
    `Visita de obra completada · N° ${esc(v.numero)}`,
    [
      fila('N° de obra', esc(v.numero)),
      fila('Cliente', esc(v.cliente)),
      fila('Persona de contacto', esc(v.contacto_cliente)),
      fila('Número de contacto', v.contacto_celular ? `<a href="tel:${esc(String(v.contacto_celular).replace(/[^\d+]/g, ''))}" style="color:#1c3867">${esc(v.contacto_celular)}</a>` : ''),
      fila('Supervisor', esc(v.completada_nombre)),
      fila('Tipo de cruce', esc(CRUCES[v.tipo_cruce] || v.tipo_cruce)),
      fila('Largo', esc(largo)),
      fila('Disposición de caños', canos.map(esc).join('<br>')),
      fila('Ubicación', maps),
      fila('Fotos', Object.entries(ARCHIVOS).map(([k, l]) => `${l}: ${cuenta(k)}`).join(' · ')),
      v.observaciones ? fila('Observaciones', esc(v.observaciones).replace(/\n/g, '<br>')) : '',
    ].join(''),
    link,
    'Ver la visita en la app',
  )
  const texto = [
    `Visita de obra completada · N° ${v.numero}`,
    `Cliente: ${v.cliente || '—'}`,
    `Persona de contacto: ${v.contacto_cliente || '—'}`,
    `Número de contacto: ${v.contacto_celular || '—'}`,
    `Supervisor: ${v.completada_nombre || '—'}`,
    `Tipo de cruce: ${CRUCES[v.tipo_cruce] || '—'}`,
    `Largo: ${largo || '—'}`,
    `Disposición de caños: ${canos.join(' + ') || '—'}`,
    `Ubicación: ${v.maps_url || '—'}`,
    v.observaciones ? `Observaciones: ${v.observaciones}` : '',
    '',
    `Ver la visita: ${link}`,
  ]
    .filter((l) => l !== null)
    .join('\n')

  try {
    const r = await enviarA(para, { asunto: `Visita de obra completada · N° ${v.numero}${v.cliente ? ` · ${v.cliente}` : ''}`, texto, html })
    return res.status(200).json(r)
  } catch (e) {
    console.error('Error enviando mail', e)
    return res.status(200).json({ enviado: false, motivo: e.message })
  }
}
