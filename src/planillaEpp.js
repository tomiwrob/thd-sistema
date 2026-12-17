// Planilla de entrega de ropa de trabajo y EPP – Resolución SRT 299/11, Anexo I (FR-2017-6.3.2-REV.6)
import { fmtFecha } from './util'
import { dniDeCuil } from './ropa'

const RENGLONES = 18
const PRIMERA = 9

async function plantilla(ExcelJS) {
  const buf = await (await fetch('/plantillas/epp_299.xlsx')).arrayBuffer()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf)
  wb.definedNames.model = [] // el área de impresión que reescribe ExcelJS hace que Excel marque error
  return wb
}

const copiarEstilo = (cell) => {
  cell.style = JSON.parse(JSON.stringify(cell.style || {}))
}

/**
 * persona: { nombre, apellido, cuil, funcion }, equipo: nombre del equipo,
 * lineas: [{ fecha, producto: {nombre, tipo_modelo, marca, certificacion}, talle, cantidad }]
 */
export async function descargarPlanillaEpp(persona, equipo, lineas, nombreArchivo) {
  const ExcelJS = (await import('exceljs')).default
  const ordenadas = [...lineas].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
  const paginas = []
  for (let i = 0; i < Math.max(1, ordenadas.length); i += RENGLONES) paginas.push(ordenadas.slice(i, i + RENGLONES))

  const wb = await plantilla(ExcelJS)
  const base = wb.worksheets[0]
  // Una hoja por cada 18 renglones: se copia la hoja de la plantilla
  for (let p = 1; p < paginas.length; p++) {
    const ws = wb.addWorksheet(`${base.name} (${p + 1})`)
    ws.model = { ...base.model, name: ws.name, id: ws.id, merges: [] }
    for (const rango of base.model.merges || []) ws.mergeCells(rango)
    ws.pageSetup = { ...base.pageSetup }
  }

  const nombre = `${persona.apellido || ''} ${persona.nombre || ''}`.trim()
  const dni = dniDeCuil(persona.cuil)
  wb.worksheets.forEach((ws, p) => {
    const poner = (addr, valor) => {
      const c = ws.getCell(addr)
      copiarEstilo(c)
      c.value = valor
    }
    poner('A5', `       Nombre y Apellido del Trabajador:  ${nombre}`)
    poner('K5', `    D.N.I.: ${dni}`)
    poner('A7', `       Puesto: ${persona.funcion || '—'}${equipo ? `   ·   Equipo: ${equipo}` : ''}`)
    ws.getCell('A7').font = { ...(ws.getCell('A5').font || {}), bold: false, italic: false }
    ws.getCell('A7').alignment = { horizontal: 'left', vertical: 'middle' }
    paginas[p].forEach((l, i) => {
      const r = PRIMERA + i
      const prod = l.producto || {}
      poner(`B${r}`, `${prod.nombre || ''}${l.talle && l.talle !== 'Único' ? ` (talle ${l.talle})` : ''}`)
      poner(`D${r}`, prod.tipo_modelo || '')
      poner(`F${r}`, prod.marca || '')
      poner(`H${r}`, prod.certificacion ? 'SI' : 'NO')
      poner(`I${r}`, Number(l.cantidad))
      ws.getCell(`I${r}`).alignment = { ...(ws.getCell(`I${r}`).alignment || {}), horizontal: 'center' }
      poner(`J${r}`, fmtFecha(l.fecha))
    })
    if (paginas.length > 1) poner('A27', `          Información adicional: hoja ${p + 1} de ${paginas.length}`)
  })

  const out = await wb.xlsx.writeBuffer()
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = nombreArchivo || `Planilla_299-11_${nombre.replace(/\W+/g, '_')}.xlsx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
