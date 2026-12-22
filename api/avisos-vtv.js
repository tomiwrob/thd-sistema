// Función de Vercel que corre una vez por día (vercel.json → crons).
// Avisa por mail a los editores cuando a un vehículo le falta 1 mes o menos para el vencimiento de la VTV.
// Variables en Vercel: GMAIL_USER, GMAIL_APP_PASSWORD, SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET (y VITE_SUPABASE_URL).
import nodemailer from 'nodemailer'
import { conExtra } from './_correo.js'
import tls from 'node:tls'
import { createClient } from '@supabase/supabase-js'

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const fecha = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '')
const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e || '')
const hoyAR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10) // hora de Argentina

export default async function handler(req, res) {
  const { GMAIL_USER, GMAIL_APP_PASSWORD, SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET, VITE_SUPABASE_URL } = process.env
  if (!CRON_SECRET || req.headers.authorization !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: 'No autorizado' })
  if (!GMAIL_USER || !GMAIL_APP_PASSWORD || !SUPABASE_SERVICE_ROLE_KEY)
    return res.status(200).json({ enviado: false, motivo: 'Faltan variables de entorno' })

  const sb = createClient(VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const hoy = hoyAR()
  const limite = new Date(Date.parse(hoy) + 30 * 864e5).toISOString().slice(0, 10)

  // Vehículos que vencen dentro de 30 días (o ya vencidos) y que todavía no se avisaron para ese vencimiento
  const { data: vehs, error } = await sb
    .from('vehiculos')
    .select('id, marca, modelo, patente, equipo_id, vtv_vencimiento, vtv_aviso_para')
    .not('vtv_vencimiento', 'is', null)
    .lte('vtv_vencimiento', limite)
    .order('vtv_vencimiento')
  if (error) return res.status(500).json({ error: error.message })
  const pendientes = (vehs || []).filter((v) => v.vtv_aviso_para !== v.vtv_vencimiento)
  if (!pendientes.length) return res.status(200).json({ enviado: false, motivo: 'Nada por avisar hoy' })

  const [{ data: equipos }, { data: editores }] = await Promise.all([
    sb.from('equipos').select('id, nombre'),
    sb.from('perfiles').select('email').eq('rol', 'editor'),
  ])
  const para = conExtra([...new Set((editores || []).map((e) => (e.email || '').toLowerCase()))].filter(emailValido))
  if (!para.length) return res.status(200).json({ enviado: false, motivo: 'No hay editores' })

  const dias = (v) => Math.round((Date.parse(v.vtv_vencimiento) - Date.parse(hoy)) / 864e5)
  const estado = (v) => (dias(v) < 0 ? `vencida hace ${-dias(v)} día(s)` : dias(v) === 0 ? 'vence hoy' : `vence en ${dias(v)} día(s)`)
  const eq = (v) => equipos?.find((e) => e.id === v.equipo_id)?.nombre || 'Sin equipo'
  const filas = pendientes
    .map(
      (v) => `<tr>
  <td style="padding:8px;border-bottom:1px solid #dde3ea"><strong>${esc(v.patente || '—')}</strong></td>
  <td style="padding:8px;border-bottom:1px solid #dde3ea">${esc([v.marca, v.modelo].filter(Boolean).join(' '))}</td>
  <td style="padding:8px;border-bottom:1px solid #dde3ea">${esc(eq(v))}</td>
  <td style="padding:8px;border-bottom:1px solid #dde3ea">${fecha(v.vtv_vencimiento)}</td>
  <td style="padding:8px;border-bottom:1px solid #dde3ea;color:${dias(v) < 0 ? '#c0392b' : '#8a5a00'};font-weight:700">${estado(v)}</td>
</tr>`,
    )
    .join('')
  const appUrl = `https://${req.headers['x-forwarded-host'] || req.headers.host}`
  const html = `<!doctype html><html><body style="margin:0;background:#f3f5f8;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:640px;margin:0 auto;padding:24px 16px">
 <div style="background:#fff;border-radius:12px;border-top:5px solid #f2a900;padding:24px">
  <div style="font-size:13px;color:#687786;font-weight:600">THD Argentina · Sistema de obras</div>
  <h1 style="font-size:20px;color:#1c3867;margin:6px 0 8px">VTV por vencer</h1>
  <p style="font-size:14px;color:#1c2733;margin:0 0 16px">${pendientes.length === 1 ? 'Este vehículo tiene' : 'Estos vehículos tienen'} la VTV vencida o por vencer en los próximos 30 días:</p>
  <table style="border-collapse:collapse;font-size:14px;width:100%">
   <tr style="text-align:left;color:#687786;font-size:12px"><th style="padding:8px">Patente</th><th style="padding:8px">Vehículo</th><th style="padding:8px">Equipo</th><th style="padding:8px">Vencimiento</th><th style="padding:8px">Estado</th></tr>
   ${filas}
  </table>
  <a href="${appUrl}" style="display:inline-block;margin-top:20px;background:#7aaedd;color:#1c3867;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:8px">Abrir el sistema</a>
 </div>
 <p style="font-size:12px;color:#687786;text-align:center;margin-top:14px">Cada vencimiento se avisa una sola vez. Al cargar la nueva fecha de VTV en Administración → Vehículos, el próximo aviso llega un mes antes de esa fecha.</p>
</div></body></html>`
  const texto = ['VTV por vencer (próximos 30 días):', ...pendientes.map((v) => `- ${v.patente} ${[v.marca, v.modelo].filter(Boolean).join(' ')} (${eq(v)}): ${fecha(v.vtv_vencimiento)}, ${estado(v)}`), '', appUrl].join('\n')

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
  const asunto = `VTV por vencer: ${pendientes.map((v) => v.patente).join(', ')}`
  let ok = 0
  const errores = []
  for (const to of para) {
    try {
      await transporte.sendMail({ from: `"THD Argentina - Sistema de obras" <${GMAIL_USER}>`, to, subject: asunto, text: texto, html })
      ok++
    } catch (e) {
      errores.push(`${to}: ${e.message}`)
    }
  }
  // Se marca como avisado solo si el mail salió para al menos un editor
  if (ok) {
    for (const v of pendientes) await sb.from('vehiculos').update({ vtv_aviso_para: v.vtv_vencimiento }).eq('id', v.id)
  }
  if (errores.length) console.error('Errores enviando aviso de VTV', errores)
  return res.status(200).json({ enviado: ok > 0, vehiculos: pendientes.length, destinatarios: ok, errores })
}
