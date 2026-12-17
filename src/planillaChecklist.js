// Descarga un check list en el formato original R-2024 - 5.3 (planilla Excel de la empresa)
import { fmtFecha } from './util'

// Celda donde va la respuesta de cada ítem en la planilla
const CELDAS = {
  luz_alta: 'C16', luz_baja: 'C17', giro_del_der: 'C18', giro_del_izq: 'C19', giro_tra_der: 'C20',
  giro_tra_izq: 'C21', balizas: 'C22', marcha_atras: 'C23', cable_cadena: 'C24', luz_patente: 'C25',
  parabrisas: 'F16', luneta: 'F17', limpiaparabrisas: 'F18', espejo_retrovisor: 'F19', espejos_laterales: 'F20',
  tablero: 'J16', freno_mano: 'J17', freno_servicio: 'J18', cinturon_chofer: 'J19', cinturon_copiloto: 'J20',
  cinturon_posterior: 'J21', orden_cabina: 'J22', direccion: 'J23',
  llanta_del_der: 'C29', llanta_del_izq: 'C30', llanta_pos_der: 'C31', llanta_pos_izq: 'C32',
  llanta_repuesto: 'C33', herramientas_ruedas: 'C34',
  conos: 'F29', extintor: 'F30', alarma_retroceso: 'F31', kit_antiderrame: 'F32', senalizacion: 'F33', botiquin: 'F34',
  seguro: 'J30', registro: 'J31', cedula: 'J32',
}
const COLOR = { R: 'FF8A5A00', M: 'FFC0392B' }

/** Corta un texto en renglones de hasta `ancho` caracteres. */
function renglones(texto, ancho, max) {
  const out = []
  for (const parrafo of String(texto || '').split('\n')) {
    let linea = ''
    for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
      if ((linea + ' ' + palabra).trim().length > ancho) {
        out.push(linea)
        linea = palabra
      } else linea = (linea + ' ' + palabra).trim()
    }
    out.push(linea)
  }
  return out.filter((l, i) => l || i < out.length - 1).slice(0, max)
}

export async function descargarPlanillaChecklist(c, equipoNombre) {
  const ExcelJS = (await import('exceljs')).default
  const buf = await (await fetch('/plantillas/checklist_vehiculos.xlsx')).arrayBuffer()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf)
  wb.definedNames.model = [] // el área de impresión que reescribe ExcelJS hace que Excel marque error
  const ws = wb.worksheets[0]
  // Cada celda que se toca recibe su propia copia del estilo (en la planilla varias celdas comparten estilo)
  const propio = (cell) => {
    cell.style = JSON.parse(JSON.stringify(cell.style || {}))
    return cell
  }
  const poner = (addr, valor, extra = {}) => {
    const cell = propio(ws.getCell(addr))
    cell.value = valor
    if (extra.centrar) cell.alignment = { ...(cell.alignment || {}), horizontal: 'center', vertical: 'middle' }
    if (extra.izquierda) cell.alignment = { ...(cell.alignment || {}), horizontal: 'left', vertical: 'middle' }
    if ('negrita' in extra || extra.color) {
      const f = { ...(cell.font || {}), bold: !!extra.negrita }
      if (extra.color) f.color = { argb: extra.color }
      else delete f.color
      cell.font = f
    }
  }

  // En la planilla, "Cable, cadena y/o estrobo" y "Luz de patente" no tienen casilla de respuesta:
  // se separa la columna C para poder marcarlas.
  for (const r of [24, 25]) {
    ws.unMergeCells(`A${r}:C${r}`)
    ws.mergeCells(`A${r}:B${r}`)
    ws.getCell(`C${r}`).style = JSON.parse(JSON.stringify(ws.getCell('C23').style || {}))
  }

  // Encabezado
  poner('A5', `TIPO DE VEHICULO: ${c.tipo || ''}`)
  poner('D5', `Patente: ${c.patente || ''}`)
  poner('G5', `VTV: ${c.vtv ? fmtFecha(c.vtv) : ''}`)
  poner('A6', `Marca: ${c.marca || ''}`)
  poner('A7', `CONDUCTOR: ${c.conductor || ''}`)
  poner('G7', `FECHA: ${fmtFecha(c.fecha)}`)
  poner('D12', c.hora ? c.hora.slice(0, 5) : '', { centrar: true })
  poner('D13', equipoNombre || '', { centrar: true })
  if (c.km_inicial !== null && c.km_inicial !== undefined) poner('H13', Number(c.km_inicial), { centrar: true })
  if (c.km_final !== null && c.km_final !== undefined) poner('I13', Number(c.km_final), { centrar: true })
  for (const a of ['H13', 'I13']) ws.getCell(a).numFmt = '#,##0'

  // Respuestas (B / R / M / NA)
  for (const [key, addr] of Object.entries(CELDAS)) {
    const v = c.respuestas?.[key]
    if (v) poner(addr, v, { centrar: true, negrita: v === 'R' || v === 'M', color: COLOR[v] })
  }

  // Observaciones pos-operacional
  poner('D38', `Necesita Realizarse: ${c.necesita_reparacion ? 'SI' : 'NO'}`)
  poner('D39', `Motivo: ${c.motivo || ''}`)
  poner('D40', `Revisado Por: ${c.revisado_por || ''}`)

  // Nombres sobre las firmas
  ws.mergeCells('B46:C46')
  poner('B46', c.conductor || '', { centrar: true })
  ws.mergeCells('G46:H46')
  poner('G46', c.revisado_por || '', { centrar: true })

  // Choques y raspaduras (renglones F51 a F58)
  renglones(c.choques, 60, 8).forEach((l, i) => poner(`F${51 + i}`, l, { izquierda: true, negrita: false }))

  const out = await wb.xlsx.writeBuffer()
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `Check_list_${(c.patente || 'vehiculo').replace(/\W+/g, '')}_${c.fecha}.xlsx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
