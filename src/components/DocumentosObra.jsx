import { useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { usePermisos } from '../permisos'
import { nombreObra } from '../util'

export const CATEGORIAS_DOC = {
  interferencias: 'Interferencias',
  planos: 'Planos',
  fotos: 'Fotos',
  permisos: 'Permisos',
}
const MAX_MB = 50
const ACEPTA = '.pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/jpeg,image/png,image/heic,image/heif'
const LADO_MAX = 2560

const extension = (nombre) => (nombre.split('.').pop() || '').toLowerCase()
const esHeic = (f) => /heic|heif/i.test(f.type) || ['heic', 'heif'].includes(extension(f.name))
const esImagen = (tipo) => /^image\/(jpeg|png|webp|gif)/.test(tipo || '')
const esPdf = (tipo, nombre) => tipo === 'application/pdf' || extension(nombre) === 'pdf'
const permitido = (f) => esHeic(f) || ['pdf', 'jpg', 'jpeg', 'png'].includes(extension(f.name))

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
async function preparar(file) {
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
                    <div key={d.id} className="doc-card">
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

      {verFoto && (
        <div className="visor" onClick={(e) => (e.stopPropagation(), setVerFoto(null))}>
          <img src={urls[verFoto.id]} alt={verFoto.nombre} />
          <div className="visor-pie">{verFoto.nombre} · tocá para cerrar</div>
        </div>
      )}
    </div>
  )
}
