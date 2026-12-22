// Utilidades de mail compartidas (los archivos que empiezan con "_" no son funciones de Vercel).
import nodemailer from 'nodemailer'
import tls from 'node:tls'

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
export const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e || '')

export function transporte() {
  const { GMAIL_USER, GMAIL_APP_PASSWORD } = process.env
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: (process.env.SMTP_PORT || '465') === '465',
    auth: { user: GMAIL_USER, pass: process.env.SMTP_HOST ? GMAIL_APP_PASSWORD : GMAIL_APP_PASSWORD.replace(/\s+/g, '') },
    // Hostings como Ferozo/DonWeb usan un certificado a nombre del proveedor (*.ferozo.com): se acepta también ese nombre.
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
}

/** Envía un mail por destinatario (los envíos con copia oculta suelen ir a spam). */
export async function enviarA(para, { asunto, texto, html }) {
  const t = transporte()
  const errores = []
  for (const to of para) {
    try {
      await t.sendMail({ from: `"THD Argentina - Sistema de obras" <${process.env.GMAIL_USER}>`, to, subject: asunto, text: texto, html })
    } catch (e) {
      errores.push(`${to}: ${e.message}`)
    }
  }
  if (errores.length) console.error('Errores enviando mail', errores)
  return { enviado: errores.length < para.length, destinatarios: para.length - errores.length, errores }
}

export const fila = (k, v) =>
  `<tr><td style="padding:6px 12px 6px 0;color:#687786;font-weight:600;vertical-align:top;white-space:nowrap">${k}</td><td style="padding:6px 0;color:#1c2733">${v || '—'}</td></tr>`

export const plantilla = (titulo, filas, link, boton) => `<!doctype html><html><body style="margin:0;background:#f3f5f8;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
 <div style="background:#fff;border-radius:12px;border-top:5px solid #7aaedd;padding:24px">
  <div style="font-size:13px;color:#687786;font-weight:600">THD Argentina · Sistema de obras</div>
  <h1 style="font-size:20px;color:#1c3867;margin:6px 0 18px">${titulo}</h1>
  <table style="border-collapse:collapse;font-size:14px;width:100%">${filas}</table>
  <a href="${link}" style="display:inline-block;margin-top:20px;background:#7aaedd;color:#1c3867;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:8px">${boton}</a>
 </div>
 <p style="font-size:12px;color:#687786;text-align:center;margin-top:14px">Recibís este aviso porque tenés permiso de edición en el sistema de obras.</p>
</div></body></html>`

/** Direcciones que reciben copia de todos los avisos (además de los administradores).
 *  Se puede cambiar con la variable AVISOS_EXTRA en Vercel (separadas por coma; vacía = ninguna). */
export const AVISOS_EXTRA = (process.env.AVISOS_EXTRA ?? 'tomiwroblenski99@gmail.com')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(emailValido)
export const conExtra = (lista) => [...new Set([...lista, ...AVISOS_EXTRA])]
