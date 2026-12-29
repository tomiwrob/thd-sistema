// Descarga un check list de máquina en el formato R-2022-2.5.1-REV.1 (FORMULARIO CHECK LIST & STOP WORK)
import { CODIGO_FORM, SECCIONES_CM, evaluarCM } from './checklistMaquinas'
import { fmtFecha } from './util'

const FUENTE = 'Calibri'
const fino = { style: 'thin', color: { argb: 'FF000000' } }
const grueso = { style: 'medium', color: { argb: 'FF000000' } }
const punteado = { style: 'dotted', color: { argb: 'FF000000' } }
const borde = (b) => ({ top: b, left: b, bottom: b, right: b })
const centro = { horizontal: 'center', vertical: 'middle', wrapText: true }

export async function descargarPlanillaChecklistMaquina(c, { centro: nombreCentro, equipo } = {}) {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  wb.creator = 'THD Argentina - Sistema de obras'
  const ws = wb.addWorksheet('Check list', {
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
    views: [{ showGridLines: false }],
  })
  // A margen · B pregunta · C · D SI · E · F NO · G · H acciones · I margen
  ws.columns = [2, 38, 2, 9, 8, 9, 2, 40, 2].map((width) => ({ width }))
  const celda = (addr, value, estilo = {}) => {
    const x = ws.getCell(addr)
    x.value = value
    x.font = { name: FUENTE, size: 9, ...(estilo.font || {}) }
    x.alignment = estilo.alignment || centro
    if (estilo.border) x.border = estilo.border
    if (estilo.fill) x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: estilo.fill } }
    return x
  }
  const rango = (a, b, value, estilo) => {
    ws.mergeCells(`${a}:${b}`)
    const x = celda(a, value, estilo)
    // bordes en todo el rango combinado
    if (estilo?.border) {
      const [c1, r1] = [a.replace(/\d+/, ''), Number(a.replace(/\D+/, ''))]
      const [c2, r2] = [b.replace(/\d+/, ''), Number(b.replace(/\D+/, ''))]
      for (let r = r1; r <= r2; r++)
        for (let col = c1.charCodeAt(0); col <= c2.charCodeAt(0); col++) ws.getCell(`${String.fromCharCode(col)}${r}`).border = estilo.border
    }
    return x
  }

  // ---------- Encabezado ----------
  ws.getRow(1).height = 8
  for (const r of [2, 3, 4]) ws.getRow(r).height = 20
  rango('B2', 'B4', '', { border: borde(fino) })
  try {
    const logo = await (await fetch('/logo-thd.png')).arrayBuffer()
    const id = wb.addImage({ buffer: logo, extension: 'png' })
    ws.addImage(id, { tl: { col: 1.45, row: 1.25 }, ext: { width: 120, height: 56 }, editAs: 'oneCell' })
  } catch {
    /* sin logo */
  }
  rango('C2', 'G4', 'FORMULARIO CHECK LIST & STOP WORK', { border: borde(fino), font: { bold: true, size: 11 } })
  rango('H2', 'H4', CODIGO_FORM, { border: borde(fino), font: { bold: true, italic: true, size: 11 } })

  ws.getRow(5).height = 8
  ws.getRow(6).height = 18
  celda('B6', `CHECK LIST TUNELERA FECHA:  ${fmtFecha(c.fecha)}${c.hora ? `  ${String(c.hora).slice(0, 5)} h` : ''}`, {
    border: borde(punteado),
    font: { bold: true },
    alignment: { horizontal: 'left', vertical: 'middle', indent: 1 },
  })
  rango('D6', 'F6', `Máquina : ${[c.maquina, nombreCentro && nombreCentro !== c.maquina ? `(${nombreCentro})` : ''].filter(Boolean).join(' ')}`, {
    border: borde(grueso),
    font: { bold: true },
    alignment: { horizontal: 'left', vertical: 'middle', indent: 1, shrinkToFit: true },
  })
  celda('H6', 'ACCIONES', { border: borde(grueso) })
  ws.getRow(7).height = 6
  ws.getRow(8).height = 15
  celda('D8', 'SI', { border: borde(grueso) })
  celda('F8', 'NO', { border: borde(grueso) })

  // ---------- Preguntas ----------
  const r0 = c.respuestas || {}
  let r = 9
  for (const s of SECCIONES_CM) {
    if (s.arranque) {
      ws.getRow(r).height = 8
      r++
      ws.getRow(r).height = 30
      celda(`B${r}`, s.titulo, { border: borde(punteado), font: { bold: true } })
      rango(`D${r}`, `F${r}`, s.texto, { border: borde(grueso), font: { bold: true } })
      r++
      continue
    }
    ws.getRow(r).height = 16
    celda(`B${r}`, s.titulo, { font: { bold: true }, border: { top: punteado, left: punteado, right: punteado } })
    r++
    for (const p of s.preguntas) {
      ws.getRow(r).height = 32
      celda(`B${r}`, p.texto, { border: borde(punteado) })
      const v = r0[p.key]
      const disparada = v === p.malo
      celda(`D${r}`, v === 'si' ? 'X' : '', { border: borde(fino), font: { bold: true, size: 16, color: { argb: disparada ? 'FFC00000' : 'FF000000' } } })
      celda(`F${r}`, v === 'no' ? 'X' : '', { border: borde(fino), font: { bold: true, size: 16, color: { argb: disparada ? 'FFC00000' : 'FF000000' } } })
      celda(`H${r}`, p.accion, {
        border: borde(punteado),
        font: disparada ? { bold: true, color: { argb: 'FFC00000' } } : {},
        fill: disparada ? 'FFFDE9E7' : undefined,
      })
      r++
      ws.getRow(r).height = 6
      r++
    }
  }

  // ---------- Resultado y firma ----------
  const { stop } = evaluarCM(r0)
  const ok = stop.length === 0 && !c.stop_work
  ws.getRow(r).height = 8
  r++
  const rr = r
  for (let i = 0; i < 4; i++) ws.getRow(rr + i).height = 20
  rango(`D${rr}`, `F${rr + 3}`, ok ? 'SE PUEDEN COMENZAR LOS TRABAJOS' : 'STOP WORK\nNO SE PUEDEN COMENZAR LOS TRABAJOS', {
    border: borde(grueso),
    font: { bold: true, italic: ok, size: ok ? 10 : 11, color: { argb: ok ? 'FF000000' : 'FFC00000' } },
    fill: ok ? undefined : 'FFFDE9E7',
  })
  celda(`G${rr + 1}`, '→', { font: { size: 12 } })
  rango(`H${rr}`, `H${rr + 1}`, 'FIRMA: ______________________________', {
    border: borde(punteado),
    font: { bold: true },
    alignment: { horizontal: 'left', vertical: 'middle', indent: 1 },
  })
  rango(`H${rr + 2}`, `H${rr + 3}`, `ACLARACIÓN:\n${c.aclaracion || '______________________________'}`, { border: borde(punteado), font: { bold: true } })
  if (equipo) celda(`B${rr + 3}`, `Equipo: ${equipo}`, { alignment: { horizontal: 'left', vertical: 'middle', indent: 1 } })
  r = rr + 4

  if (c.observaciones) {
    ws.getRow(r).height = 8
    r++
    ws.getRow(r).height = Math.min(120, 16 + 12 * Math.ceil(String(c.observaciones).length / 110))
    rango(`B${r}`, `H${r}`, `Observaciones: ${c.observaciones}`, {
      border: borde(punteado),
      alignment: { horizontal: 'left', vertical: 'top', wrapText: true, indent: 1 },
    })
    r++
  }
  // marco exterior
  ws.getRow(r).height = 8
  ws.pageSetup.printArea = undefined

  const out = await wb.xlsx.writeBuffer()
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `Check_list_${(c.maquina || 'maquina').replace(/[\\/:*?"<>|]+/g, '-')}_${c.fecha}.xlsx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
