// Formulario CHECK LIST & STOP WORK · R-2022-2.5.1-REV.1 (tuneleras)
// malo: la respuesta que dispara la acción · tipo: 'stop' = no arrancar / stop work, 'corregir' = corregir antes de seguir

export const CODIGO_FORM = 'R-2022-2.5.1-REV.1'

export const SECCIONES_CM = [
  {
    titulo: 'Inspección Visual:',
    preguntas: [
      {
        key: 'manchas_motor',
        texto: '¿Hay manchas de pérdida de aceite hidráulico en el motor?',
        malo: 'si',
        tipo: 'stop',
        accion: 'En caso de "SI", comunicarse con el Mecánico y coordinar revisión y no poner en marcha',
      },
      {
        key: 'manchas_radiador',
        texto: '¿Hay manchas de pérdida de aceite hidráulico en el radiador?',
        malo: 'si',
        tipo: 'stop',
        accion: 'En caso de "SI", comunicarse con el Mecánico y coordinar revisión y no poner en marcha',
      },
    ],
  },
  {
    titulo: 'Medición de Fluidos:',
    preguntas: [
      {
        key: 'nivel_aceite_motor',
        texto: '¿El nivel del aceite de motor se encuentra correcto?',
        malo: 'no',
        tipo: 'corregir',
        accion: 'En caso de "NO", rellenarlo antes de encender la Tunelera',
      },
      {
        key: 'nivel_aceite_hidraulico',
        texto: '¿El nivel del aceite hidráulico se encuentra correcto?',
        malo: 'no',
        tipo: 'corregir',
        accion: 'En caso de "NO", rellenarlo antes de encender la Tunelera',
      },
      {
        key: 'nivel_liquido_radiador',
        texto: '¿El nivel del líquido del radiador se encuentra correcto?',
        malo: 'no',
        tipo: 'corregir',
        accion: 'En caso de "NO", rellenarlo antes de encender la Tunelera',
      },
    ],
  },
  { arranque: true, titulo: 'SE PROCEDE AL ARRANQUE:', texto: 'POR FAVOR ARRANQUE LA MÁQUINA' },
  {
    titulo: 'ENGRASE:',
    preguntas: [
      { key: 'engraso_carro', texto: '¿Engrasó el carro?', malo: 'no', tipo: 'corregir', accion: 'En caso de "NO", engrasarlo' },
      { key: 'engraso_brazos', texto: '¿Engrasó los brazos portabarra?', malo: 'no', tipo: 'corregir', accion: 'En caso de "NO", engrasarlo' },
    ],
  },
  {
    titulo: 'VERIFICACIÓN DE FUNCIONAMIENTO DE PARTES',
    preguntas: [
      { key: 'puesta_tierra', texto: '¿Colocó puesta a tierra?', malo: 'no', tipo: 'corregir', accion: 'En caso de "NO", colocarla' },
      {
        key: 'bomba_agua',
        texto: '¿Funciona la bomba de agua?',
        malo: 'no',
        tipo: 'stop',
        accion: 'En caso de "NO", proceder al stopwork y coordinar con el mecánico para repararlo',
      },
      {
        key: 'mordazas',
        texto: '¿Funcionan las mordazas?',
        malo: 'no',
        tipo: 'stop',
        accion: 'En caso de "NO", proceder al stopwork y coordinar con el mecánico para repararlo',
      },
      {
        key: 'porta_barras',
        texto: '¿Suben y bajan los porta barras?',
        malo: 'no',
        tipo: 'stop',
        accion: 'En caso de "NO", proceder al stopwork y coordinar con el mecánico para repararlo',
      },
      {
        key: 'giro_tiro',
        texto: '¿Funciona el giro y tiro?',
        malo: 'no',
        tipo: 'stop',
        accion: 'En caso de "NO", proceder al stopwork y coordinar con el mecánico para repararlo',
      },
    ],
  },
]

export const PREGUNTAS_CM = SECCIONES_CM.flatMap((s) => s.preguntas || [])

/** Respuestas que disparan acción, separadas en stop work y para corregir */
export function evaluarCM(respuestas = {}) {
  const disparadas = PREGUNTAS_CM.filter((p) => respuestas[p.key] === p.malo)
  return {
    stop: disparadas.filter((p) => p.tipo === 'stop'),
    corregir: disparadas.filter((p) => p.tipo === 'corregir'),
    faltan: PREGUNTAS_CM.filter((p) => !respuestas[p.key]),
  }
}
