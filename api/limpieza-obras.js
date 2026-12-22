// Obras finalizadas.
//  - Al finalizar una obra (lo llama la app) o en la corrida diaria: avisa por mail a los editores que la obra se
//    finalizó, cuánta documentación tiene (se borra a mano con BORRAR DOCUMENTOS) y cuándo se borran las fotos de partes.
//  - Corrida diaria (vercel.json → crons): 30 días después de finalizada la obra borra las fotos de sus partes
//    confirmados (remitos, planillas, ATS). La foto del frente de trabajo se conserva. La documentación NO se borra sola.
// Variables en Vercel: GMAIL_USER, GMAIL_APP_PASSWORD, SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET, VITE_SUPABASE_URL
// (y SMTP_HOST / SMTP_PORT si se manda desde el correo de la empresa).
import nodemailer from 'nodemailer'
import { conExtra } from './_correo.js'
import tls from 'node:tls'
import { createClient } from '@supabase/supabase-js'

const DIAS = 30
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const fecha = (t) => new Date(t).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })
const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e || '')
const fechaBorrado = (finalizada) => new Date(Date.parse(finalizada) + DIAS * 864e5)
const nombreObra = (o) => (o.numero ? `N° ${o.numero}${o.ubicacion ? ` · ${o.ubicacion}` : ''}` : o.nombre || o.ubicacion || 'Obra')
const peso = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1).replace('.', ',')} MB`)

function transporte() {
  const { GMAIL_USER, GMAIL_APP_PASSWORD } = process.env
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: (process.env.SMTP_PORT || '465') === '465',
    auth: { user: GMAIL_USER, pass: process.env.SMTP_HOST ? GMAIL_APP_PASSWORD : GMAIL_APP_PASSWORD.replace(/\s+/g, '') },
    // Hostings como Ferozo/DonWeb usan un certificado a nombre del proveedor: se verifica igual, aceptando ese nombre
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

/** Manda el aviso de obra finalizada. Devuelve true si salió al menos un mail. */
async function avisar(sb, obra, appUrl, excluir) {
  const [{ data: docs }, { data: partes }] = await Promise.all([
    sb.from('obra_documentos').select('categoria, tamano').eq('obra_id', obra.id),
    sb.from('partes_diarios').select('id').eq('obra_id', obra.id),
  ])
  const { data: editores } = await sb.from('perfiles').select('id, email').eq('rol', 'editor')
  const para = conExtra([...new Set((editores || []).filter((e) => e.id !== excluir).map((e) => (e.email || '').toLowerCase()))].filter(emailValido))
  if (!para.length) return false

  const borraFotos = fecha(fechaBorrado(obra.finalizada_at))
  const cat = { interferencias: 'Interferencias', planos: 'Planos', fotos: 'Fotos', permisos: 'Permisos', otros: 'Permisos' }
  const porCat = {}
  let total = 0
  for (const d of docs || []) {
    porCat[d.categoria] = (porCat[d.categoria] || 0) + 1
    total += Number(d.tamano || 0)
  }
  const resumenDocs = Object.entries(porCat)
    .map(([k, n]) => `${cat[k] || k}: ${n}`)
    .join(' · ')
  const fila = (k, v) =>
    `<tr><td style="padding:6px 0;color:#687786;width:190px;vertical-align:top">${k}</td><td style="padding:6px 0;color:#1c2733">${v}</td></tr>`
  const html = `<!doctype html><html><body style="margin:0;background:#f3f5f8;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:640px;margin:0 auto;padding:24px 16px">
 <div style="background:#fff;border-radius:12px;border-top:5px solid #c0392b;padding:24px">
  <div style="font-size:13px;color:#687786;font-weight:600">THD Argentina · Sistema de obras</div>
  <h1 style="font-size:20px;color:#1c3867;margin:6px 0 14px">Obra finalizada: ${esc(nombreObra(obra))}</h1>
  <table style="border-collapse:collapse;font-size:14px;width:100%">
   ${fila('Cliente', esc(obra.cliente || '—'))}
   ${fila('Finalizada', fecha(obra.finalizada_at))}
   ${fila('Partes diarios', String(partes?.length || 0))}
   ${fila('Documentación', docs?.length ? `${docs.length} archivos (${peso(total)})<br><span style="color:#687786">${esc(resumenDocs)}</span>` : 'Sin archivos')}
  </table>
  <p style="font-size:14px;color:#1c2733;margin:16px 0 6px">${
    docs?.length
      ? 'La documentación <strong>no se borra sola</strong>: cuando ya no la necesiten, bórrenla desde Obras → Documentación → <strong>BORRAR DOCUMENTOS</strong>.'
      : 'La obra no tiene documentación cargada.'
  }</p>
  <p style="font-size:14px;color:#1c2733;margin:0">Las fotos de remitos, planillas y ATS de sus partes confirmados se borran automáticamente el <strong>${borraFotos}</strong> (se conserva la foto del frente de trabajo). Si la obra se reabre antes, no se borra nada.</p>
  <a href="${appUrl}" style="display:inline-block;margin-top:20px;background:#7aaedd;color:#1c3867;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:8px">Abrir el sistema</a>
 </div>
</div></body></html>`
  const texto = [
    `Obra finalizada: ${nombreObra(obra)}`,
    `Cliente: ${obra.cliente || '—'}`,
    `Finalizada: ${fecha(obra.finalizada_at)}`,
    `Partes diarios: ${partes?.length || 0}`,
    `Documentación: ${docs?.length ? `${docs.length} archivos (${resumenDocs})` : 'sin archivos'}`,
    docs?.length ? 'La documentación no se borra sola: se borra desde Obras → Documentación → BORRAR DOCUMENTOS.' : '',
    `Las fotos de remitos, planillas y ATS de sus partes confirmados se borran el ${borraFotos}.`,
    appUrl,
  ]
    .filter(Boolean)
    .join('\n')

  const t = transporte()
  let enviados = 0
  for (const to of para) {
    try {
      await t.sendMail({
        from: `"THD Argentina - Sistema de obras" <${process.env.GMAIL_USER}>`,
        to,
        subject: `Obra ${obra.numero || ''} finalizada${docs?.length ? ` · ${docs.length} archivos de documentación` : ''}`,
        html,
        text: texto,
      })
      enviados++
    } catch (e) {
      console.error('Error enviando mail', to, e.message)
    }
  }
  if (enviados) await sb.from('obras').update({ aviso_limpieza_at: new Date().toISOString() }).eq('id', obra.id)
  return enviados > 0
}

async function borrarArchivos(sb, paths) {
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await sb.storage.from('fotos').remove(paths.slice(i, i + 100))
    if (error) throw error
  }
}

/** Borra las fotos de los partes confirmados de una obra finalizada hace 30 días o más (no la documentación). */
async function limpiar(sb, obra) {
  const r = { obra: obra.numero || obra.id, fotos: 0, partesPendientes: 0 }
  const { data: partes } = await sb.from('partes_diarios').select('id, estado').eq('obra_id', obra.id).is('fotos_eliminadas_at', null)
  const listos = (partes || []).filter((p) => !p.estado || p.estado === 'confirmado').map((p) => p.id)
  r.partesPendientes = (partes || []).length - listos.length
  for (let i = 0; i < listos.length; i += 50) {
    const ids = listos.slice(i, i + 50)
    const { data: fotos } = await sb.from('parte_fotos').select('id, path').in('parte_id', ids).not('tipo', 'in', '(frente_trabajo,croquis)')
    if (fotos?.length) {
      await borrarArchivos(sb, fotos.map((f) => f.path))
      await sb.from('parte_fotos').delete().in('id', fotos.map((f) => f.id))
      r.fotos += fotos.length
    }
    await sb.from('partes_diarios').update({ fotos_eliminadas_at: new Date().toISOString() }).in('id', ids)
  }
  return r
}

// ---------- Espacio usado (plan gratuito de Supabase: 1 GB de archivos y 500 MB de base de datos) ----------
const MB = 1024 * 1024
const LIMITE_ARCHIVOS = Number(process.env.LIMITE_ARCHIVOS_MB || 1024) * MB
const LIMITE_BASE = Number(process.env.LIMITE_BASE_MB || 500) * MB
const NIVELES = [95, 90, 80]

/** Avisa por mail a los editores si los archivos o la base pasan el 80 % (y de nuevo al 90 % y 95 %, o cada 7 días). */
async function revisarEspacio(sb, appUrl) {
  const { data: uso, error } = await sb.rpc('uso_almacenamiento')
  if (error || !uso) return { error: error?.message || 'sin datos' }
  const pctArchivos = (uso.archivos_bytes / LIMITE_ARCHIVOS) * 100
  const pctBase = (uso.base_bytes / LIMITE_BASE) * 100
  const pct = Math.max(pctArchivos, pctBase)
  const nivel = NIVELES.find((n) => pct >= n) || 0
  const r = { archivos: Math.round(pctArchivos), base: Math.round(pctBase), aviso: false }
  if (!nivel) return r

  const { data: previo } = await sb.from('avisos_sistema').select('*').eq('clave', 'espacio').maybeSingle()
  const haceDias = previo?.enviado_at ? (Date.now() - Date.parse(previo.enviado_at)) / 864e5 : 999
  if (previo && Number(previo.valor) >= nivel && haceDias < 7) return r

  const { data: editores } = await sb.from('perfiles').select('email').eq('rol', 'editor')
  const para = conExtra([...new Set((editores || []).map((e) => (e.email || '').toLowerCase()))].filter(emailValido))
  if (!para.length) return r
  const fila = (k, usado, limite, p) =>
    `<tr><td style="padding:8px 0;color:#687786;width:160px">${k}</td><td style="padding:8px 0"><strong style="color:${p >= 90 ? '#c0392b' : p >= 80 ? '#b7791f' : '#1c2733'}">${Math.round(p)} %</strong> <span style="color:#687786">(${peso(usado)} de ${peso(limite)})</span></td></tr>`
  const html = `<!doctype html><html><body style="margin:0;background:#f3f5f8;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:640px;margin:0 auto;padding:24px 16px">
 <div style="background:#fff;border-radius:12px;border-top:5px solid ${nivel >= 90 ? '#c0392b' : '#e0a100'};padding:24px">
  <div style="font-size:13px;color:#687786;font-weight:600">THD Argentina · Sistema de obras</div>
  <h1 style="font-size:20px;color:#1c3867;margin:6px 0 14px">El espacio del sistema está al ${Math.round(pct)} %</h1>
  <table style="border-collapse:collapse;font-size:14px;width:100%">
   ${fila('Fotos y archivos', uso.archivos_bytes, LIMITE_ARCHIVOS, pctArchivos)}
   ${fila('Base de datos', uso.base_bytes, LIMITE_BASE, pctBase)}
  </table>
  <p style="font-size:14px;color:#1c2733;margin:16px 0 6px">Cuando se llene, no se van a poder subir más fotos de partes ni documentación. Para liberar espacio:</p>
  <ul style="font-size:14px;color:#1c2733;margin:0 0 6px;padding-left:20px">
   <li>Finalizar las obras terminadas (a los 30 días se borran solas las fotos de sus partes).</li>
   <li>Borrar la documentación de obras finalizadas que ya no se necesite (Obras → Documentación → BORRAR DOCUMENTOS).</li>
   <li>O pasar Supabase al plan Pro (100 GB de archivos).</li>
  </ul>
  <a href="${appUrl}" style="display:inline-block;margin-top:14px;background:#7aaedd;color:#1c3867;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:8px">Ver el detalle en Administración → Espacio</a>
 </div>
</div></body></html>`
  const texto = `El espacio del sistema está al ${Math.round(pct)} %.\nFotos y archivos: ${Math.round(pctArchivos)} % (${peso(uso.archivos_bytes)} de ${peso(LIMITE_ARCHIVOS)})\nBase de datos: ${Math.round(pctBase)} % (${peso(uso.base_bytes)} de ${peso(LIMITE_BASE)})\nDetalle en Administración → Espacio: ${appUrl}`
  const t = transporte()
  let enviados = 0
  for (const to of para) {
    try {
      await t.sendMail({
        from: `"THD Argentina - Sistema de obras" <${process.env.GMAIL_USER}>`,
        to,
        subject: `Espacio del sistema de obras al ${Math.round(pct)} %`,
        html,
        text: texto,
      })
      enviados++
    } catch (e) {
      console.error('Error enviando mail', to, e.message)
    }
  }
  if (enviados) {
    await sb.from('avisos_sistema').upsert({ clave: 'espacio', enviado_at: new Date().toISOString(), valor: nivel })
    r.aviso = true
  }
  return r
}

export default async function handler(req, res) {
  const { GMAIL_USER, GMAIL_APP_PASSWORD, SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET, VITE_SUPABASE_URL } = process.env
  if (!SUPABASE_SERVICE_ROLE_KEY) return res.status(200).json({ ok: false, motivo: 'Falta SUPABASE_SERVICE_ROLE_KEY' })
  const sb = createClient(VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const appUrl = `https://${req.headers['x-forwarded-host'] || req.headers.host}`
  const auth = req.headers.authorization || ''
  const hayMail = Boolean(GMAIL_USER && GMAIL_APP_PASSWORD)

  // 1) Llamada desde la app al finalizar una obra: solo el aviso de esa obra
  if (req.method === 'POST' && (!CRON_SECRET || auth !== `Bearer ${CRON_SECRET}`)) {
    const token = auth.replace(/^Bearer /, '')
    const { data: u } = await sb.auth.getUser(token)
    if (!u?.user) return res.status(401).json({ error: 'No autorizado' })
    const { data: perfil } = await sb.from('perfiles').select('rol').eq('id', u.user.id).single()
    if (perfil?.rol !== 'editor') return res.status(403).json({ error: 'Solo administradores' })
    const obraId = Number((typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}).obra_id)
    const { data: obra } = await sb.from('obras').select('*').eq('id', obraId).single()
    if (!obra || obra.activa !== false || !obra.finalizada_at || obra.aviso_limpieza_at)
      return res.status(200).json({ enviado: false, motivo: 'Nada para avisar' })
    if (!hayMail) return res.status(200).json({ enviado: false, motivo: 'Faltan variables de mail' })
    const enviado = await avisar(sb, obra, appUrl, u.user.id)
    return res.status(200).json({ enviado })
  }

  // 2) Corrida diaria
  if (!CRON_SECRET || auth !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: 'No autorizado' })
  const { data: finalizadas, error } = await sb.from('obras').select('*').eq('activa', false).not('finalizada_at', 'is', null)
  if (error) return res.status(500).json({ error: error.message })

  const avisos = []
  const limpiezas = []
  const corte = Date.now() - DIAS * 864e5
  for (const o of finalizadas || []) {
    try {
      if (!o.aviso_limpieza_at && hayMail && (await avisar(sb, o, appUrl))) avisos.push(o.numero || o.id)
      if (Date.parse(o.finalizada_at) <= corte) limpiezas.push(await limpiar(sb, o))
    } catch (e) {
      console.error('Error limpiando obra', o.id, e.message)
      limpiezas.push({ obra: o.numero || o.id, error: e.message })
    }
  }
  let espacio = null
  try {
    if (hayMail) espacio = await revisarEspacio(sb, appUrl)
  } catch (e) {
    espacio = { error: e.message }
  }
  return res.status(200).json({ avisos, limpiezas: limpiezas.filter((l) => l.error || l.fotos || l.partesPendientes), espacio })
}
