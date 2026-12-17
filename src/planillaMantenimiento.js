// Descarga un mantenimiento en el formato FR-2020-4.1.1-REV.1 (Formulario mantenimiento de rodados y maquinarias)
import { fmtFecha } from './util'

const PRIMERA = 10 // primer renglón de "Reparaciones al rodado/maquinaria"
const RENGLONES = 36
const ANCHO = 185 // caracteres por renglón

function renglones(texto) {
  const out = []
  for (const parrafo of String(texto || '').split('\n')) {
    let linea = ''
    for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
      if ((linea + ' ' + palabra).trim().length > ANCHO) {
        out.push(linea)
        linea = palabra
      } else linea = (linea + ' ' + palabra).trim()
    }
    out.push(linea)
  }
  while (out.length && !out[out.length - 1]) out.pop()
  return out
}

export async function descargarPlanillaMantenimiento(m) {
  const ExcelJS = (await import('exceljs')).default
  const buf = await (await fetch('/plantillas/mantenimiento_rodados.xlsx')).arrayBuffer()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf)
  wb.definedNames.model = [] // el área de impresión que reescribe ExcelJS hace que Excel marque error
  const ws = wb.worksheets[0]
  const poner = (addr, valor) => {
    const cell = ws.getCell(addr)
    cell.style = JSON.parse(JSON.stringify(cell.style || {}))
    cell.value = valor
  }

  poner('C4', fmtFecha(m.fecha))
  poner('C5', m.vehiculo || '')
  poner('C6', m.dominio || '')
  if (m.kilometraje !== null && m.kilometraje !== undefined && m.kilometraje !== '') {
    poner('C7', Number(m.kilometraje))
    ws.getCell('C7').numFmt = '#,##0'
    ws.getCell('C7').alignment = { horizontal: 'left', vertical: 'middle', indent: 1 }
  }
  poner('C8', m.mecanico || '')

  const lineas = renglones(m.reparaciones)
  // Si el texto no entra en los renglones del formulario, lo que sobra va en el último renglón, que se agranda
  const visibles = lineas.slice(0, RENGLONES - 1)
  const resto = lineas.slice(RENGLONES - 1)
  visibles.forEach((l, i) => poner(`B${PRIMERA + i}`, l))
  if (resto.length) {
    const addr = `B${PRIMERA + RENGLONES - 1}`
    poner(addr, resto.join('\n'))
    ws.getCell(addr).alignment = { horizontal: 'left', vertical: 'top', wrapText: true, indent: 1 }
    ws.getRow(PRIMERA + RENGLONES - 1).height = 12 * resto.length
  }

  const out = await wb.xlsx.writeBuffer()
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  const quien = (m.dominio || m.vehiculo || 'mantenimiento').replace(/\W+/g, '_').replace(/^_|_$/g, '')
  a.download = `Mantenimiento_${quien}_${m.fecha}.xlsx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
