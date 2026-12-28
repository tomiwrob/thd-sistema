import { useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { usePermisos } from '../permisos'
import { fmtFecha, nombreObra, textoCanos } from '../util'

export const CATEGORIAS_DOC = {
  interferencias: 'Interferencias',
  planos: 'Planos',
  fotos: 'Fotos',
  permisos: 'Permisos',
}
export const MAX_MB = 50
export const ACEPTA = '.pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/jpeg,image/png,image/heic,image/heif'
const LADO_MAX = 2560

const extension = (nombre) => (nombre.split('.').pop() || '').toLowerCase()
const esHeic = (f) => /heic|heif/i.test(f.type) || ['heic', 'heif'].includes(extension(f.name))
const esImagen = (tipo) => /^image\/(jpeg|png|webp|gif)/.test(tipo || '')
const esPdf = (tipo, nombre) => tipo === 'application/pdf' || extension(nombre) === 'pdf'
export const permitido = (f) => esHeic(f) || ['pdf', 'jpg', 'jpeg', 'png'].includes(extension(f.name))

export function fmtPeso(b) {
  if (!b && b !== 0) return ''
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`
  return `${(b / 1024 / 1024).toLocaleString('es-AR', { maximumFractionDigits: 1 })} MB`
}

/** Reduce una imagen (lado mayor 2560 px). Devuelve { blob, tipo, ext } */
async function achicar(blob, tipoSalida = 'image/jpeg') {
  const bmp = await createImageBitmap(blob)
  const escala = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * escala)
  c.height = Math.round(bmp.height * escala)
  const ctx = c.getContext('2d')
  if (tipoSalida === 'image/jpeg') {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, c.width, c.height)
  }
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  const out = await new Promise((r) => c.toBlob(r, tipoSalida, 0.85))
  if (!out) throw new Error('No se pudo procesar la imagen')
  return { blob: out, tipo: tipoSalida, ext: tipoSalida === 'image/png' ? 'png' : 'jpg', escala }
}

/** Prepara el archivo para subir: HEIC → JPG, fotos achicadas, PDF tal cual. */
export async function preparar(file) {
  const base = file.name.replace(/\.[^.]+$/, '')
  if (esHeic(file)) {
    let jpg
    try {
      // Safari abre HEIC directamente; en el resto se convierte
      jpg = await achicar(file)
    } catch {
      const heic2any = (await import('heic2any')).default
      const conv = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 })
      jpg = await achicar(Array.isArray(conv) ? conv[0] : conv)
    }
    return { blob: jpg.blob, tipo: 'image/jpeg', nombre: `${base}.jpg` }
  }
  const ext = extension(file.name)
  if (ext === 'jpg' || ext === 'jpeg') {
    try {
      const r = await achicar(file)
      if (r.blob.size < file.size) return { blob: r.blob, tipo: 'image/jpeg', nombre: `${base}.jpg` }
    } catch {
      /* se sube el original */
    }
    return { blob: file, tipo: 'image/jpeg', nombre: file.name }
  }
  if (ext === 'png') {
    // Los PNG (planos, capturas) se mantienen en PNG; solo se achican si son muy grandes
    try {
      const bmp = await createImageBitmap(file)
      if (Math.max(bmp.width, bmp.height) > LADO_MAX) {
        const r = await achicar(file, 'image/png')
        if (r.blob.size < file.size) return { blob: r.blob, tipo: 'image/png', nombre: file.name }
      }
    } catch {
      /* se sube el original */
    }
    return { blob: file, tipo: 'image/png', nombre: file.name }
  }
  return { blob: file, tipo: 'application/pdf', nombre: file.name }
}

export const TIPOS_DOC_PARTE = {
  frente_trabajo: 'Frente de trabajo',
  remito_vactor: 'Remitos de vactor',
  ats: 'ATS',
  planilla_perforacion: 'Planillas de perforación',
  croquis: 'Croquis',
}

/** Documentación que se cargó en los partes diarios de la obra. */
function DocsPartes({ obra, onCantidad, onVerFoto }) {
  const { puedeEditar } = usePermisos()
  const [items, setItems] = useState(null)
  const [filtro, setFiltro] = useState('')
  const [msg, setMsg] = useState(null)
  const [eligiendo, setEligiendo] = useState(false)
  const [elegidos, setElegidos] = useState([]) // ids de parte_fotos
  const [bajando, setBajando] = useState(null)

  const alternar = (id) => setElegidos((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]))
  const alternarVarios = (ids) =>
    setElegidos((xs) => (ids.every((id) => xs.includes(id)) ? xs.filter((x) => !ids.includes(x)) : [...new Set([...xs, ...ids])]))

  async function descargarZip() {
    const todas = (items || []).flatMap((p) => p.fotos.map((f) => ({ ...f, fecha: p.fecha })))
    const lista = todas.filter((f) => elegidos.includes(f.id))
    if (!lista.length) return
    const { default: JSZip } = await import('jszip')
    const zip = new JSZip()
    const usados = new Set()
    const fallos = []
    for (let i = 0; i < lista.length; i++) {
      const f = lista[i]
      setBajando(`Descargando ${i + 1} de ${lista.length}…`)
      const { data, error } = await supabase.storage.from('fotos').download(f.path)
      if (error) {
        fallos.push(`${TIPOS_DOC_PARTE[f.tipo]} del ${fmtFecha(f.fecha)}`)
        continue
      }
      const ext = (f.path.split('.').pop() || 'jpg').toLowerCase()
      const base = `${f.fecha || 'sin-fecha'} ${TIPOS_DOC_PARTE[f.tipo]}`
      let nombre = `${base}.${ext}`
      for (let n = 2; usados.has(`${f.tipo}/${nombre}`); n++) nombre = `${base} (${n}).${ext}`
      usados.add(`${f.tipo}/${nombre}`)
      zip.folder(TIPOS_DOC_PARTE[f.tipo]).file(nombre, data)
    }
    setBajando('Armando el ZIP…')
    const blob = await zip.generateAsync({ type: 'blob' })
    const limpio = (t) => String(t || '').replace(/[\\/:*?"<>|]+/g, '-').trim()
    const u = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = u
    a.download = `Partes obra ${limpio(obra.numero || obra.id)}${obra.nombre_obra ? ` - ${limpio(obra.nombre_obra)}` : ''}.zip`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(u), 10000)
    setBajando(null)
    if (fallos.length) window.alert(`El ZIP se descargó, pero no se pudieron incluir: ${fallos.join(', ')}`)
  }

  useEffect(() => {
    ;(async () => {
      const { data: partes, error } = await supabase
        .from('partes_diarios')
        .select('id,fecha,usuario,fotos_eliminadas_at')
        .eq('obra_id', obra.id)
        .order('fecha', { ascending: false })
      if (error) return setMsg(error.message)
      const ids = (partes || []).map((p) => p.id)
      let fotos = []
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await supabase
          .from('parte_fotos')
          .select('id,parte_id,tipo,path,created_at')
          .in('parte_id', ids.slice(i, i + 200))
          .in('tipo', Object.keys(TIPOS_DOC_PARTE))
        fotos = fotos.concat(data || [])
      }
      if (fotos.length) {
        const { data: firmadas } = await supabase.storage.from('fotos').createSignedUrls(
          fotos.map((f) => f.path),
          3600,
        )
        fotos = fotos.map((f, i) => ({ ...f, url: firmadas?.[i]?.signedUrl }))
      }
      const lista = (partes || [])
        .map((p) => ({ ...p, fotos: fotos.filter((f) => f.parte_id === p.id) }))
        .filter((p) => p.fotos.length || p.fotos_eliminadas_at)
      setItems(lista)
      onCantidad?.(fotos.length)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obra.id])

  if (msg) return <p className="error">{msg}</p>
  if (!items) return <p className="muted">Cargando…</p>
  const todas = items.flatMap((p) => p.fotos)
  const cuenta = (t) => todas.filter((f) => f.tipo === t).length
  const visibles = items
    .map((p) => ({ ...p, fotos: p.fotos.filter((f) => !filtro || f.tipo === filtro) }))
    .filter((p) => p.fotos.length || (!filtro && p.fotos_eliminadas_at))

  return (
    <>
      <p className="muted small">
        Fotos del frente de trabajo, remitos de vactor, ATS, planillas de perforación y croquis cargados en los partes diarios de esta obra. Para agregar o corregir, se hace
        desde el parte.
      </p>
      <div className="subtabs docs-filtro">
        <button className={!filtro ? 'active' : ''} onClick={() => setFiltro('')}>
          Todos ({todas.length})
        </button>
        {Object.entries(TIPOS_DOC_PARTE).map(([k, v]) => (
          <button key={k} className={filtro === k ? 'active' : ''} onClick={() => setFiltro(k)}>
            {v} ({cuenta(k)})
          </button>
        ))}
      </div>
      {puedeEditar && todas.length > 0 && !eligiendo && (
        <button className="btn" onClick={() => setEligiendo(true)}>
          ⬇ Descargar documentación de los partes
        </button>
      )}
      {puedeEditar && eligiendo && (
        <div className="wsp-panel zip-panel">
          <div className="wsp-fila">
            <strong>Descargar</strong>
            <span className="muted small">
              {elegidos.length ? `${elegidos.length} archivo${elegidos.length > 1 ? 's' : ''} elegido${elegidos.length > 1 ? 's' : ''}` : 'Tocá los archivos o elegí un tipo completo'}
            </span>
            <button type="button" className="btn small ghost" onClick={() => alternarVarios(visibles.flatMap((p) => p.fotos.map((f) => f.id)))}>
              {visibles.flatMap((p) => p.fotos).every((f) => elegidos.includes(f.id)) ? 'Quitar los de esta vista' : `Elegir todos${filtro ? ` (${TIPOS_DOC_PARTE[filtro]})` : ''}`}
            </button>
            <button type="button" className="btn small ghost" onClick={() => (setEligiendo(false), setElegidos([]))}>
              Cancelar
            </button>
          </div>
          <div className="wsp-fila">
            <button type="button" className="btn primary" disabled={!elegidos.length || !!bajando} onClick={descargarZip}>
              {bajando || `⬇ Descargar ZIP${elegidos.length ? ` (${elegidos.length})` : ''}`}
            </button>
            <span className="muted small">Se arma un ZIP con una carpeta por tipo. Cada archivo lleva la fecha del parte.</span>
          </div>
        </div>
      )}
      {!visibles.length ? (
        <p className="muted">Todavía no hay documentación cargada en los partes de esta obra.</p>
      ) : (
        visibles.map((p) => (
          <div key={p.id} className="docs-parte">
            <div className="docs-parte-head">
              <strong>Parte del {fmtFecha(p.fecha)}</strong>
              {p.usuario && <span className="muted small">{p.usuario}</span>}
              {eligiendo ? (
                <button type="button" className="btn small ghost" onClick={() => alternarVarios(p.fotos.map((f) => f.id))}>
                  {p.fotos.every((f) => elegidos.includes(f.id)) ? 'Quitar este parte' : 'Elegir todo el parte'}
                </button>
              ) : (
                <a className="btn small ghost" href={`/?parte=${p.id}`} target="_blank" rel="noreferrer">
                  Ver parte
                </a>
              )}
            </div>
            {p.fotos_eliminadas_at && (
              <p className="muted small">
                Remitos, ATS y planillas borrados automáticamente el {new Date(p.fotos_eliminadas_at).toLocaleDateString('es-AR')}.
              </p>
            )}
            <div className="docs-parte-tipos">
            {Object.keys(TIPOS_DOC_PARTE)
              .filter((t) => p.fotos.some((f) => f.tipo === t))
              .map((t) => (
                <div key={t} className="docs-parte-tipo">
                  <span className="docs-parte-lbl">{TIPOS_DOC_PARTE[t]}</span>
                  <div className="thumbs">
                    {p.fotos
                      .filter((f) => f.tipo === t)
                      .map((f) =>
                        eligiendo ? (
                          <button
                            key={f.id}
                            type="button"
                            className={`thumb elegible ${elegidos.includes(f.id) ? 'elegido' : ''}`}
                            onClick={() => alternar(f.id)}
                            aria-pressed={elegidos.includes(f.id)}
                          >
                            {/\.pdf$/i.test(f.path) ? <span className="thumb-pdf">PDF</span> : <img src={f.url} alt={TIPOS_DOC_PARTE[t]} loading="lazy" />}
                            <span className="doc-check">{elegidos.includes(f.id) ? '✓' : ''}</span>
                          </button>
                        ) : /\.pdf$/i.test(f.path) ? (
                          <a key={f.id} className="thumb" href={f.url} target="_blank" rel="noreferrer">
                            <span className="thumb-pdf">PDF</span>
                          </a>
                        ) : (
                          <button
                            key={f.id}
                            type="button"
                            className="thumb"
                            onClick={() => onVerFoto({ url: f.url, nombre: `${TIPOS_DOC_PARTE[t]} · parte del ${fmtFecha(p.fecha)}` })}
                          >
                            <img src={f.url} alt={TIPOS_DOC_PARTE[t]} loading="lazy" />
                          </button>
                        ),
                      )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </>
  )
}

export default function DocumentosObra({ obra, onClose, onCambio }) {
  const { puedeEditar } = usePermisos()
  const [docs, setDocs] = useState([])
  const [urls, setUrls] = useState({})
  const [cargando, setCargando] = useState(true)
  const [filtro, setFiltro] = useState('')
  const [categoria, setCategoria] = useState('planos')
  const [descripcion, setDescripcion] = useState('')
  const [cola, setCola] = useState([]) // archivos elegidos para subir
  const [estado, setEstado] = useState(null)
  const [msg, setMsg] = useState(null)
  const [verFoto, setVerFoto] = useState(null)
  const [vista, setVista] = useState('obra') // obra | partes
  const [cantPartes, setCantPartes] = useState(null)
  // Compartir por WhatsApp (solo administradores)
  const [compartiendo, setCompartiendo] = useState(false)
  const [elegidos, setElegidos] = useState([])
  const [listos, setListos] = useState(null) // File[] ya descargados, listos para compartir
  const [estadoWsp, setEstadoWsp] = useState(null)
  const [mensajeOk, setMensajeOk] = useState(false) // el mensaje con los datos ya se mandó (o copió)
  const [borradaEl, setBorradaEl] = useState(obra.documentacion_eliminada_at || null)
  const input = useRef(null)

  async function cargar() {
    setCargando(true)
    const { data, error } = await supabase
      .from('obra_documentos')
      .select('*')
      .eq('obra_id', obra.id)
      .order('created_at', { ascending: false })
    if (error) setMsg(error.message)
    const lista = data || []
    setDocs(lista)
    if (lista.length) {
      const { data: firmadas } = await supabase.storage.from('fotos').createSignedUrls(
        lista.map((d) => d.path),
        3600,
      )
      const m = {}
      ;(firmadas || []).forEach((f, i) => (m[lista[i].id] = f.signedUrl))
      setUrls(m)
    }
    setCargando(false)
  }

  useEffect(() => {
    cargar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obra.id])

  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && (verFoto ? setVerFoto(null) : onClose())
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [verFoto, onClose])

  function elegir(files) {
    setMsg(null)
    const nuevos = []
    const rechazados = []
    for (const f of files) {
      if (!permitido(f)) rechazados.push(`${f.name}: solo PDF, JPG, PNG o HEIC`)
      else if (f.size > MAX_MB * 1024 * 1024 && !(esHeic(f) || ['jpg', 'jpeg'].includes(extension(f.name))))
        rechazados.push(`${f.name}: pesa ${fmtPeso(f.size)} y el máximo es ${MAX_MB} MB`)
      else nuevos.push(f)
    }
    setCola((c) => [...c, ...nuevos])
    if (rechazados.length) setMsg(rechazados.join(' · '))
    if (input.current) input.current.value = ''
  }

  async function subir() {
    if (!cola.length) return
    setMsg(null)
    const errores = []
    const { data: ses } = await supabase.auth.getSession()
    const usuario = ses?.session?.user?.email || null
    let n = 0
    for (const f of cola) {
      n++
      setEstado(`Subiendo ${n} de ${cola.length}: ${f.name}`)
      try {
        const p = await preparar(f)
        if (p.blob.size > MAX_MB * 1024 * 1024) throw new Error(`pesa ${fmtPeso(p.blob.size)} y el máximo es ${MAX_MB} MB`)
        const path = `obras/${obra.id}/${categoria}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${p.nombre.replace(/[^\w.-]+/g, '_')}`
        const up = await supabase.storage.from('fotos').upload(path, p.blob, { contentType: p.tipo })
        if (up.error) throw up.error
        const { error } = await supabase.from('obra_documentos').insert({
          obra_id: obra.id,
          categoria,
          nombre: p.nombre,
          path,
          tipo: p.tipo,
          tamano: p.blob.size,
          descripcion: descripcion.trim() || null,
          usuario,
        })
        if (error) {
          await supabase.storage.from('fotos').remove([path])
          throw error
        }
      } catch (e) {
        errores.push(`${f.name}: ${e.message || e}`)
      }
    }
    setEstado(null)
    setCola([])
    setDescripcion('')
    if (errores.length) setMsg(`No se pudieron subir: ${errores.join(' · ')}`)
    await cargar()
    onCambio?.()
  }

  async function borrar(d) {
    if (!window.confirm(`¿Borrar "${d.nombre}"? No se puede deshacer.`)) return
    const { error } = await supabase.from('obra_documentos').delete().eq('id', d.id)
    if (error) return setMsg(error.message)
    await supabase.storage.from('fotos').remove([d.path])
    await cargar()
    onCambio?.()
  }

  async function borrarTodo() {
    const total = docs.length
    const numero = String(obra.numero || '').trim()
    const pregunta = `Se van a borrar los ${total} archivos de documentación de la obra ${nombreObra(obra)}. No se puede deshacer.`
    if (numero) {
      const r = window.prompt(`${pregunta}\n\nPara confirmar, escribí el número de obra (${numero}):`)
      if (r === null) return
      if (r.trim().toLowerCase() !== numero.toLowerCase()) return setMsg('El número no coincide: no se borró nada.')
    } else if (!window.confirm(pregunta)) return
    setMsg(null)
    setEstado(`Borrando ${total} archivos…`)
    try {
      const paths = docs.map((d) => d.path)
      for (let i = 0; i < paths.length; i += 100) {
        const { error } = await supabase.storage.from('fotos').remove(paths.slice(i, i + 100))
        if (error) throw error
      }
      const { error } = await supabase.from('obra_documentos').delete().eq('obra_id', obra.id)
      if (error) throw error
      const ahora = new Date().toISOString()
      await supabase.from('obras').update({ documentacion_eliminada_at: ahora }).eq('id', obra.id)
      setBorradaEl(ahora)
    } catch (e) {
      setMsg(`No se pudo borrar todo: ${e.message || e}`)
    }
    setEstado(null)
    await cargar()
    onCambio?.()
  }

  async function descargar(d) {
    const { data, error } = await supabase.storage.from('fotos').download(d.path)
    if (error) return setMsg(error.message)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(data)
    a.download = d.nombre
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  const visibles = docs.filter((d) => !filtro || d.categoria === filtro)

  const MAX_WSP_MB = 100
  const pesoElegidos = docs.filter((d) => elegidos.includes(d.id)).reduce((t, d) => t + (d.tamano || 0), 0)
  // Mensaje que va antes de los documentos: cliente, caños, largo y ubicación (datos de la obra)
  const canosObra = textoCanos(obra.configuracion_canos)
  const largoObra = obra.largo_m !== null && obra.largo_m !== undefined && obra.largo_m !== '' ? `${Number(obra.largo_m).toLocaleString('es-AR')} m` : ''
  const mapsObra = obra.maps_url || ''
  const faltanWsp = [!canosObra && 'cantidad de caños', !largoObra && 'largo del cruce', !mapsObra && 'link de Google Maps'].filter(Boolean)
  const mensajeWsp = [
    obra.cliente && `*Cliente:* ${obra.cliente}`,
    canosObra && `*Caños:* ${canosObra}`,
    largoObra && `*Largo del cruce:* ${largoObra}`,
    mapsObra && `*Ubicación:* ${mapsObra}`,
  ]
    .filter(Boolean)
    .join('\n')
  async function copiarMensaje() {
    try {
      await navigator.clipboard.writeText(mensajeWsp)
      return true
    } catch {
      return false
    }
  }
  function alternar(id) {
    setListos(null)
    setMensajeOk(false)
    setElegidos((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]))
  }
  function salirDeCompartir() {
    setCompartiendo(false)
    setElegidos([])
    setListos(null)
    setMensajeOk(false)
    setEstadoWsp(null)
  }
  // Paso 1: bajar los archivos elegidos (el navegador pide compartir enseguida después de un toque, por eso son dos pasos)
  async function prepararWsp() {
    const lista = docs.filter((d) => elegidos.includes(d.id))
    if (!lista.length) return
    setListos(null)
    setMensajeOk(false)
    const files = []
    for (let i = 0; i < lista.length; i++) {
      const d = lista[i]
      setEstadoWsp(`Preparando ${i + 1} de ${lista.length}: ${d.nombre}…`)
      const { data, error } = await supabase.storage.from('fotos').download(d.path)
      if (error) {
        setEstadoWsp(null)
        return window.alert(`No se pudo bajar “${d.nombre}”: ${error.message}`)
      }
      files.push(new File([data], d.nombre, { type: d.tipo || data.type || 'application/octet-stream' }))
    }
    const puede = typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files })
    if (puede) {
      setListos(files)
      setEstadoWsp(null)
      return
    }
    // Este navegador no comparte archivos: se copia el mensaje, se descargan los archivos y se adjuntan en WhatsApp Web
    const copiado = mensajeWsp ? await copiarMensaje() : false
    for (const f of files) {
      const u = URL.createObjectURL(f)
      const a = document.createElement('a')
      a.href = u
      a.download = f.name
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(u), 4000)
    }
    setEstadoWsp(
      `Este navegador no permite compartir archivos directo. ${copiado ? 'Se copió el mensaje y se' : 'Se'} descargaron ${files.length} archivo${files.length > 1 ? 's' : ''}: abrí el grupo en WhatsApp Web, ${copiado ? 'pegá el mensaje (Ctrl+V), ' : ''}y después arrastrá los archivos al chat.`,
    )
  }
  // Paso 2: el mensaje con los datos de la obra, solo, para que llegue antes que los documentos
  async function enviarMensajeWsp() {
    setEstadoWsp(null)
    if (navigator.share) {
      try {
        await navigator.share({ text: mensajeWsp })
        setMensajeOk(true)
        return
      } catch (e) {
        if (e?.name === 'AbortError') return
      }
    }
    if (await copiarMensaje()) {
      setMensajeOk(true)
      setEstadoWsp('Se copió el mensaje: pegalo en el grupo y después tocá "3. Enviar archivos".')
    } else setEstadoWsp('No se pudo compartir ni copiar el mensaje. Copialo del cuadro de arriba.')
  }
  // Paso 3: los archivos, sin texto (el mensaje ya se mandó aparte)
  async function enviarWsp() {
    if (!listos) return
    try {
      await navigator.share({ files: listos })
      salirDeCompartir()
    } catch (e) {
      if (e?.name !== 'AbortError') setEstadoWsp(`No se pudo compartir: ${e.message}`)
    }
  }
  const cuenta = (c) => docs.filter((d) => d.categoria === c).length
  const grupos = Object.keys(CATEGORIAS_DOC).filter((c) => visibles.some((d) => d.categoria === c))

  return (
    <div className="modal-fondo" onClick={onClose}>
      <div className="modal modal-docs" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="modal-sub">Documentación de obra</div>
            <h3>{nombreObra(obra)}</h3>
            {obra.cliente && <div className="modal-sub">{obra.cliente}</div>}
          </div>
          <button className="btn ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>

        <div className="docs-vistas">
          <button className={vista === 'obra' ? 'active' : ''} onClick={() => setVista('obra')}>
            📁 Documentación de obra ({docs.length})
          </button>
          <button className={vista === 'partes' ? 'active' : ''} onClick={() => setVista('partes')}>
            📋 De los partes diarios{cantPartes !== null ? ` (${cantPartes})` : ''}
          </button>
        </div>

        <div hidden={vista !== 'partes'}>
          <DocsPartes obra={obra} onCantidad={setCantPartes} onVerFoto={setVerFoto} />
        </div>

        <div hidden={vista !== 'obra'}>
        {obra.activa === false && obra.finalizada_at && (
          <div className="aviso docs-finalizada">
            <span>
              {!docs.length && borradaEl
                ? `Obra finalizada. La documentación se borró el ${new Date(borradaEl).toLocaleDateString('es-AR')}.`
                : `Obra finalizada el ${new Date(obra.finalizada_at).toLocaleDateString('es-AR')}. La documentación no se borra sola: cuando ya no la necesiten, bórrenla con este botón.`}
            </span>
            {puedeEditar && docs.length > 0 && (
              <button className="btn danger" disabled={Boolean(estado)} onClick={borrarTodo}>
                BORRAR DOCUMENTOS
              </button>
            )}
          </div>
        )}
        {puedeEditar && (
          <div className="docs-subir">
            <div className="docs-subir-fila">
              <label>
                <span>Categoría</span>
                <select value={categoria} onChange={(e) => setCategoria(e.target.value)} disabled={Boolean(estado)}>
                  {Object.entries(CATEGORIAS_DOC).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label className="docs-desc">
                <span>Descripción (opcional)</span>
                <input
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  placeholder="Ej.: interferencias de gas tramo 1"
                  disabled={Boolean(estado)}
                />
              </label>
            </div>
            <div
              className="docs-drop"
              onClick={() => !estado && input.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                if (!estado) elegir([...e.dataTransfer.files])
              }}
            >
              <strong>+ Elegir archivos</strong>
              <span>o arrastralos acá · PDF, JPG, PNG o HEIC · hasta {MAX_MB} MB cada uno</span>
              <input ref={input} type="file" multiple accept={ACEPTA} hidden onChange={(e) => elegir([...e.target.files])} />
            </div>
            {cola.length > 0 && (
              <div className="docs-cola">
                {cola.map((f, i) => (
                  <span key={i} className="doc-chip">
                    {f.name} · {fmtPeso(f.size)}
                    {!estado && (
                      <button type="button" onClick={() => setCola((c) => c.filter((_, j) => j !== i))} title="Quitar">
                        ×
                      </button>
                    )}
                  </span>
                ))}
                <button className="btn primary" disabled={Boolean(estado)} onClick={subir}>
                  {estado ? 'Subiendo…' : `Subir ${cola.length} archivo${cola.length > 1 ? 's' : ''} a ${CATEGORIAS_DOC[categoria]}`}
                </button>
              </div>
            )}
            {estado && <p className="muted small">{estado}</p>}
          </div>
        )}
        {msg && <p className="error">{msg}</p>}

        <div className="subtabs docs-filtro">
          <button className={!filtro ? 'active' : ''} onClick={() => setFiltro('')}>
            Todos ({docs.length})
          </button>
          {Object.entries(CATEGORIAS_DOC).map(([k, v]) => (
            <button key={k} className={filtro === k ? 'active' : ''} onClick={() => setFiltro(k)}>
              {v} ({cuenta(k)})
            </button>
          ))}
        </div>

        {puedeEditar && docs.length > 0 && !compartiendo && (
          <button className="btn wsp" onClick={() => setCompartiendo(true)}>
            <span aria-hidden="true">🟢</span> Compartir por WhatsApp
          </button>
        )}
        {puedeEditar && compartiendo && (
          <div className="wsp-panel">
            <div className="wsp-fila">
              <strong>Compartir por WhatsApp</strong>
              <span className="muted small">
                {elegidos.length
                  ? `${elegidos.length} archivo${elegidos.length > 1 ? 's' : ''} · ${fmtPeso(pesoElegidos)}`
                  : 'Tocá los archivos que querés mandar'}
              </span>
              <button
                type="button"
                className="btn small ghost"
                onClick={() => {
                  setListos(null)
                  setElegidos(visibles.every((d) => elegidos.includes(d.id)) ? elegidos.filter((id) => !visibles.some((d) => d.id === id)) : [...new Set([...elegidos, ...visibles.map((d) => d.id)])])
                }}
              >
                {visibles.every((d) => elegidos.includes(d.id)) ? 'Quitar los de esta vista' : `Elegir todos${filtro ? ` (${CATEGORIAS_DOC[filtro]})` : ''}`}
              </button>
              <button type="button" className="btn small ghost" onClick={salirDeCompartir}>
                Cancelar
              </button>
            </div>
            {pesoElegidos > MAX_WSP_MB * 1024 * 1024 && (
              <p className="aviso small">Son más de {MAX_WSP_MB} MB: WhatsApp puede rechazar el envío. Mandalos en partes.</p>
            )}
            {mensajeWsp ? (
              <div className="wsp-mensaje">
                <span className="muted small">Mensaje que se manda antes de los documentos:</span>
                <pre>{mensajeWsp.replace(/\*/g, '')}</pre>
              </div>
            ) : null}
            {faltanWsp.length > 0 && (
              <p className="aviso small">
                A esta obra le falta: <strong>{faltanWsp.join(', ')}</strong>. Se puede mandar igual (esa línea no va en el mensaje), o completarlo antes con
                Editar en la lista de obras.
              </p>
            )}
            <div className="wsp-fila">
              {!listos ? (
                <button type="button" className="btn wsp" disabled={!elegidos.length || !!estadoWsp?.startsWith('Preparando')} onClick={prepararWsp}>
                  {estadoWsp?.startsWith('Preparando') ? 'Preparando…' : '1. Preparar archivos'}
                </button>
              ) : !mensajeOk && mensajeWsp ? (
                <>
                  <button type="button" className="btn wsp listo" onClick={enviarMensajeWsp}>
                    2. Enviar mensaje con los datos
                  </button>
                  <button type="button" className="btn small ghost" onClick={() => setMensajeOk(true)}>
                    Saltear
                  </button>
                </>
              ) : (
                <button type="button" className="btn wsp listo" onClick={enviarWsp}>
                  {mensajeWsp ? '3. Enviar archivos' : '2. Enviar archivos'}
                </button>
              )}
              {listos && (
                <span className="muted small">
                  {!mensajeOk && mensajeWsp ? 'Elegí WhatsApp y el grupo. Después volvé acá para mandar los archivos.' : 'Elegí WhatsApp y el mismo grupo.'}
                </span>
              )}
            </div>
            {estadoWsp && <p className="muted small">{estadoWsp}</p>}
            {estadoWsp?.startsWith('Este navegador') && (
              <a className="btn small wsp" href="https://web.whatsapp.com/" target="_blank" rel="noreferrer">
                Abrir WhatsApp Web
              </a>
            )}
          </div>
        )}

        {cargando ? (
          <p className="muted">Cargando…</p>
        ) : !visibles.length ? (
          <p className="muted">{puedeEditar ? 'Todavía no hay archivos. Subilos desde arriba.' : 'Todavía no hay archivos cargados.'}</p>
        ) : (
          grupos.map((c) => (
            <div key={c}>
              <h4>{CATEGORIAS_DOC[c]}</h4>
              <div className="docs-grilla">
                {visibles
                  .filter((d) => d.categoria === c)
                  .map((d) => (
                    <div
                      key={d.id}
                      className={`doc-card ${compartiendo ? 'eligiendo' : ''} ${elegidos.includes(d.id) ? 'elegido' : ''}`}
                      onClickCapture={
                        compartiendo
                          ? (e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              alternar(d.id)
                            }
                          : undefined
                      }
                    >
                      {compartiendo && (
                        <span className="doc-check" aria-hidden="true">
                          {elegidos.includes(d.id) ? '✓' : ''}
                        </span>
                      )}
                      {esImagen(d.tipo) ? (
                        <button type="button" className="doc-thumb" onClick={() => setVerFoto(d)}>
                          {urls[d.id] && <img src={urls[d.id]} alt={d.nombre} loading="lazy" />}
                        </button>
                      ) : (
                        <a className="doc-thumb doc-pdf" href={urls[d.id]} target="_blank" rel="noreferrer">
                          {esPdf(d.tipo, d.nombre) ? 'PDF' : extension(d.nombre).toUpperCase()}
                        </a>
                      )}
                      <div className="doc-info">
                        <div className="doc-nombre" title={d.nombre}>
                          {d.nombre}
                        </div>
                        {d.descripcion && <div className="doc-desc">{d.descripcion}</div>}
                        <div className="muted small">
                          {[d.created_at && new Date(d.created_at).toLocaleDateString('es-AR'), fmtPeso(d.tamano)].filter(Boolean).join(' · ')}
                        </div>
                        <div className="doc-acciones">
                          <a className="btn small" href={urls[d.id]} target="_blank" rel="noreferrer">
                            Abrir
                          </a>
                          <button className="btn small ghost" onClick={() => descargar(d)}>
                            ⬇
                          </button>
                          {puedeEditar && (
                            <button className="btn small danger" onClick={() => borrar(d)}>
                              Borrar
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ))
        )}
        </div>
      </div>

      {verFoto && (
        <div className="visor" onClick={(e) => (e.stopPropagation(), setVerFoto(null))}>
          <img src={verFoto.url || urls[verFoto.id]} alt={verFoto.nombre} />
          <div className="visor-pie">{verFoto.nombre} · tocá para cerrar</div>
        </div>
      )}
    </div>
  )
}
