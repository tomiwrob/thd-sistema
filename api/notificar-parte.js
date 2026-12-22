// Función de Vercel: avisa por mail a los editores cuando se carga un parte diario.
// Variables de entorno en Vercel: GMAIL_USER, GMAIL_APP_PASSWORD (y las VITE_SUPABASE_* que ya existen).
import nodemailer from 'nodemailer'
import { conExtra } from './_correo.js'
import tls from 'node:tls'
import { createClient } from '@supabase/supabase-js'

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const fecha = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '')
const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e || '')

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' })
  const { GMAIL_USER, GMAIL_APP_PASSWORD, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY } = process.env
  if (!GMAIL_USER || !GMAIL_APP_PASSWORD) return res.status(200).json({ enviado: false, motivo: 'Faltan GMAIL_USER / GMAIL_APP_PASSWORD en Vercel' })

  const token = (req.headers.authorization || '').replace(/^Bearer /, '')
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  const parteId = Number(body.parte_id)
  if (!token || !parteId) return res.status(400).json({ error: 'Falta el usuario o el parte' })

  // Se consulta con el usuario que cargó el parte: la base de datos aplica sus permisos.
  const sb = createClient(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  })
  const { data: u, error: eu } = await sb.auth.getUser(token)
  if (eu || !u?.user) return res.status(401).json({ error: 'Sesión inválida' })

  const { data: p, error: ep } = await sb.from('partes_diarios').select('*').eq('id', parteId).single()
  if (ep || !p) return res.status(404).json({ error: 'Parte no encontrado' })

  const [gente, fotos, equipo, centro, editores, obra] = await Promise.all([
    sb.from('parte_personal').select('apellido,nombre').eq('parte_id', parteId).order('apellido'),
    sb.from('parte_fotos').select('tipo').eq('parte_id', parteId),
    p.equipo_id ? sb.from('equipos').select('nombre').eq('id', p.equipo_id).single() : { data: null },
    p.centro_costo_id ? sb.from('centros_costo').select('codigo,nombre').eq('id', p.centro_costo_id).single() : { data: null },
    sb.from('perfiles').select('id,email').eq('rol', 'editor'),
    p.obra_id ? sb.from('obras').select('numero,supervisor_id').eq('id', p.obra_id).single() : { data: null },
  ])

  const para = conExtra([...new Set((editores.data || []).filter((e) => e.id !== u.user.id).map((e) => (e.email || '').toLowerCase()))].filter(
    emailValido,
  ))
  if (!para.length) return res.status(200).json({ enviado: false, motivo: 'No hay editores a quien avisar' })

  const cuenta = (t) => (fotos.data || []).filter((f) => f.tipo === t).length
  const personal = (gente.data || []).map((g) => `${esc(g.apellido)}, ${esc(g.nombre)}`)
  const appUrl = `https://${req.headers['x-forwarded-host'] || req.headers.host}`
  const link = `${appUrl}/?parte=${parteId}`
  const fila = (k, v) =>
    `<tr><td style="padding:6px 12px 6px 0;color:#687786;font-weight:600;vertical-align:top;white-space:nowrap">${k}</td><td style="padding:6px 0;color:#1c2733">${v || '—'}</td></tr>`

  const html = `<!doctype html><html><body style="margin:0;background:#f3f5f8;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
 <div style="background:#fff;border-radius:12px;border-top:5px solid #7aaedd;padding:24px">
  <div style="font-size:13px;color:#687786;font-weight:600">THD Argentina · Sistema de obras</div>
  <h1 style="font-size:20px;color:#1c3867;margin:6px 0 18px">Nuevo parte diario · ${esc(fecha(p.fecha))}</h1>
  <table style="border-collapse:collapse;font-size:14px;width:100%">
   ${p.obrador ? fila('Obra', 'OBRADOR (el equipo no fue a ninguna obra)') : obra.data?.numero ? fila('N° de obra', esc(obra.data.numero)) : ''}
   ${fila('Ubicación', esc(p.ubicacion))}
   ${fila('Cliente', esc(p.cliente))}
   ${fila('Centro de costo', esc(centro.data ? `${centro.data.codigo} · ${centro.data.nombre}` : ''))}
   ${fila('Equipo', esc(equipo.data?.nombre))}
   ${fila(`Personal (${personal.length})`, personal.join('<br>'))}
   ${fila('Fotos', `Frente de trabajo: ${cuenta('frente_trabajo')} · Planillas de perforación: ${cuenta('planilla_perforacion')} · ATS: ${cuenta('ats')}${p.vactor_contratado ? ` · Remitos de vactor: ${cuenta('remito_vactor')}` : ''}`)}
   ${fila('GPS', p.gps_lat != null ? `<a href="https://www.google.com/maps?q=${p.gps_lat},${p.gps_lng}" style="color:#1c3867">Ver en Google Maps</a> (±${esc(p.gps_precision)} m)` : '<span style="color:#c0392b;font-weight:700">Sin GPS</span>')}
   ${fila('Tareas', esc(p.tareas).replace(/\n/g, '<br>'))}
   ${p.observaciones ? fila('Observaciones', esc(p.observaciones).replace(/\n/g, '<br>')) : ''}
   ${fila('Cargado por', esc(p.usuario))}
   ${p.estado === 'pendiente' ? fila('Estado', '<span style="color:#8a5a00;font-weight:700">Por confirmar por el supervisor</span>') : ''}
  </table>
  <a href="${link}" style="display:inline-block;margin-top:20px;background:#7aaedd;color:#1c3867;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:8px">Ver el parte en la app</a>
 </div>
 <p style="font-size:12px;color:#687786;text-align:center;margin-top:14px">Recibís este aviso porque tenés permiso de edición en el sistema de obras.</p>
</div></body></html>`

  const texto = [
    `Nuevo parte diario · ${fecha(p.fecha)}`,
    `Ubicación: ${p.ubicacion || '—'}`,
    `Cliente: ${p.cliente || '—'}`,
    `Equipo: ${equipo.data?.nombre || '—'}`,
    `Personal: ${(gente.data || []).map((g) => `${g.apellido}, ${g.nombre}`).join(' / ') || '—'}`,
    `Tareas: ${p.tareas || '—'}`,
    `Cargado por: ${p.usuario || '—'}`,
    '',
    `Ver el parte: ${link}`,
  ].join('\n')

  try {
    const transporte = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: Number(process.env.SMTP_PORT || 465),
      secure: (process.env.SMTP_PORT || '465') === '465',
      auth: { user: GMAIL_USER, pass: process.env.SMTP_HOST ? GMAIL_APP_PASSWORD : GMAIL_APP_PASSWORD.replace(/\s+/g, '') },
      // Hostings como Ferozo/DonWeb usan un certificado a nombre del proveedor (ej.: *.ferozo.com) y no del dominio
      // de la empresa. Se sigue verificando que el certificado sea válido, pero se acepta también el nombre del proveedor.
      tls: {
        checkServerIdentity: (host, cert) => {
          const nombres = [host, ...(process.env.SMTP_CERT_HOST || 'ferozo.com').split(',').map((s) => s.trim()).filter(Boolean)]
          let error
          for (const n of nombres) {
            error = tls.checkServerIdentity(n, cert)
            if (!error) return undefined
          }
          return error
        },
      },
    })
    // Un mail por destinatario, con su dirección en "Para" (los envíos con copia oculta suelen marcarse como spam)
    const asunto = `Parte diario ${fecha(p.fecha)} · ${p.ubicacion || 'Sin ubicación'}${equipo.data ? ` · ${equipo.data.nombre}` : ''}`
    const errores = []
    for (const to of para) {
      try {
        await transporte.sendMail({
          from: `"THD Argentina - Sistema de obras" <${GMAIL_USER}>`,
          to,
          subject: asunto,
          text: texto,
          html,
        })
      } catch (e) {
        errores.push(`${to}: ${e.message}`)
      }
    }
    if (errores.length) console.error('Errores enviando mail', errores)
    return res.status(200).json({ enviado: errores.length < para.length, destinatarios: para.length - errores.length, errores })
  } catch (e) {
    console.error('Error enviando mail', e)
    return res.status(200).json({ enviado: false, motivo: e.message })
  }
}
