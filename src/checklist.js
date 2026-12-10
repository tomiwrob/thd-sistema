// Check list pre uso de camiones y camionetas (R-2024 - 5.3 Rev.0)

export const ESTADOS = {
  B: { label: 'Bien', clase: 'b' },
  R: { label: 'Regular', clase: 'r' },
  M: { label: 'Mal', clase: 'm' },
  NA: { label: 'No aplica', clase: 'na' },
}

// nn: punto NO NEGOCIABLE (el conductor no debe mover el vehículo si no está en Bien)
export const SECCIONES_CL = [
  {
    id: 'luces',
    titulo: 'Sistema de luces',
    items: [
      { key: 'luz_alta', label: 'Luz delantera alta' },
      { key: 'luz_baja', label: 'Luz delantera baja' },
      { key: 'giro_del_der', label: 'Giro delantero derecho' },
      { key: 'giro_del_izq', label: 'Giro delantero izquierdo' },
      { key: 'giro_tra_der', label: 'Giro trasero derecho' },
      { key: 'giro_tra_izq', label: 'Giro trasero izquierdo' },
      { key: 'balizas', label: 'Balizas' },
      { key: 'marcha_atras', label: 'Marcha atrás' },
      { key: 'cable_cadena', label: 'Cable, cadena y/o estrobo' },
      { key: 'luz_patente', label: 'Luz de patente' },
    ],
  },
  {
    id: 'externa',
    titulo: 'Parte externa',
    items: [
      { key: 'parabrisas', label: 'Parabrisas delantero' },
      { key: 'luneta', label: 'Luneta trasera' },
      { key: 'limpiaparabrisas', label: 'Limpiaparabrisas' },
      { key: 'espejo_retrovisor', label: 'Espejo retrovisor' },
      { key: 'espejos_laterales', label: 'Espejos laterales' },
    ],
  },
  {
    id: 'interna',
    titulo: 'Parte interna',
    items: [
      { key: 'tablero', label: 'Estado de tablero / indicadores operativos' },
      { key: 'freno_mano', label: 'Freno de mano', nn: true },
      { key: 'freno_servicio', label: 'Freno de servicio', nn: true },
      { key: 'cinturon_chofer', label: 'Cinturón de seguridad chofer', nn: true },
      { key: 'cinturon_copiloto', label: 'Cinturón de seguridad copiloto', nn: true },
      { key: 'cinturon_posterior', label: 'Cinturón de seguridad asiento posterior', nn: true },
      { key: 'orden_cabina', label: 'Orden y limpieza de cabina' },
      { key: 'direccion', label: 'Dirección', nn: true },
    ],
  },
  {
    id: 'llantas',
    titulo: 'Estado de llantas',
    items: [
      { key: 'llanta_del_der', label: 'Llanta/cubierta delantera derecha' },
      { key: 'llanta_del_izq', label: 'Llanta/cubierta delantera izquierda' },
      { key: 'llanta_pos_der', label: 'Llanta/cubierta posterior derecha' },
      { key: 'llanta_pos_izq', label: 'Llanta/cubierta posterior izquierda' },
      { key: 'llanta_repuesto', label: 'Llanta de repuesto' },
      { key: 'herramientas_ruedas', label: 'Herramientas y palanca de ruedas' },
    ],
  },
  {
    id: 'accesorios',
    titulo: 'Accesorios de seguridad',
    items: [
      { key: 'conos', label: 'Conos de seguridad (2)' },
      { key: 'extintor', label: 'Extintor' },
      { key: 'alarma_retroceso', label: 'Alarma de retroceso', nn: true },
      { key: 'kit_antiderrame', label: 'Kit antiderrame' },
      { key: 'senalizacion', label: 'Elementos de señalización' },
      { key: 'botiquin', label: 'Botiquín' },
    ],
  },
  {
    id: 'documentacion',
    titulo: 'Documentación',
    opciones: ['B', 'M', 'NA'],
    items: [
      { key: 'seguro', label: 'Seguro' },
      { key: 'registro', label: 'Registro / categoría' },
      { key: 'cedula', label: 'Cédula de identidad' },
    ],
  },
]

export const ITEMS = SECCIONES_CL.flatMap((s) => s.items.map((i) => ({ ...i, seccion: s.titulo })))

export const respuestasIniciales = () => Object.fromEntries(ITEMS.map((i) => [i.key, 'B']))

/** Puntos NN que no están en Bien (No aplica se acepta). */
export const fallasNN = (resp) => ITEMS.filter((i) => i.nn && (resp?.[i.key] === 'R' || resp?.[i.key] === 'M'))

/** Todos los ítems en Regular o Mal. */
export const novedades = (resp) => ITEMS.filter((i) => resp?.[i.key] === 'R' || resp?.[i.key] === 'M')
