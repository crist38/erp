// Lectura del "Listado de montaje" PDF de WinPerfil (FastReport).
// Cada ventana empieza en una página con su posición (V3), descripción y viñetas, y sigue con
// la tabla de materiales (Perfiles y refuerzos, Vidrios, Accesorios, Mano de obra), que puede
// continuar en la página siguiente. La tabla se arma por la posición de cada texto en la página,
// porque las celdas ocupan varias líneas. Ejemplo revisado: A / 108 (Gloria Cortes, 7 ventanas Veratec).

export type SeccionListado = 'perfiles' | 'vidrios' | 'accesorios' | 'mano_obra'

export interface MaterialListado {
  seccion: SeccionListado
  referencia: string
  descripcion: string
  color: string
  /** ALTO, ANCHO o vacío */
  posicion: string
  cantidad: number
  /** Largo de corte o ancho del vidrio, en mm (o metros para sellos) */
  ancho: number
  alto: number
  angulos: [number, number] | null
}

export interface TermopanelListado {
  composicion: string
  cristal1: { tipo: string; espesor: number }
  cristal2: { tipo: string; espesor: number }
  separador: { espesor: number; color: string }
  ancho: number
  alto: number
  cantidad: number
}

export interface VentanaListado {
  indice: number
  posicion: string
  descripcion: string
  fabricante: string | null
  serie: string | null
  color: string | null
  medida: string | null
  superficie: string | null
  cantidad: number
  materiales: MaterialListado[]
  termopaneles: TermopanelListado[]
  horasFabricacion: number | null
  horasInstalacion: number | null
}

export interface ListadoMontaje {
  numero: string | null
  cliente: string | null
  obra: string | null
  ventanas: VentanaListado[]
  linea: 'pvc' | 'aluminio' | null
  avisos: string[]
}

interface Texto { s: string; x: number; y: number }

const SECCIONES: Record<string, SeccionListado> = {
  'perfiles y refuerzos': 'perfiles', vidrios: 'vidrios', accesorios: 'accesorios', 'mano de obra': 'mano_obra',
}

const numero = (t: string) => Number(t.replace(/\./g, '').replace(',', '.'))
const esNumero = (t: string) => /^\d+(?:[.,]\d+)?$/.test(t.trim())

async function textosPorPagina(datos: Uint8Array): Promise<Texto[][]> {
  const { getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(datos)
  const paginas: Texto[][] = []
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n)
    const tc = await page.getTextContent()
    paginas.push((tc.items as { str?: string; transform?: number[] }[])
      .filter((i) => i.str?.trim() && i.transform)
      .map((i) => ({ s: i.str!.trim(), x: i.transform![4], y: i.transform![5] }))
      .sort((a, b) => b.y - a.y || a.x - b.x))
  }
  return paginas
}

/** Une textos en líneas (misma altura ±2) de arriba hacia abajo. */
function lineas(textos: Texto[]): string[] {
  const filas: Texto[][] = []
  for (const t of [...textos].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const f = filas.find((r) => Math.abs(r[0].y - t.y) <= 2)
    if (f) f.push(t)
    else filas.push([t])
  }
  return filas.map((f) => f.sort((a, b) => a.x - b.x).map((t) => t.s).join(' '))
}

function leerCabeceraVentana(textos: Texto[], yCantidad: number, yTabla: number) {
  const zona = textos.filter((t) => t.y < yCantidad - 1 && t.y > yTabla + 1)
  const pos = zona.find((t) => t.x < 120 && /^V\d+[A-Z]?$/i.test(t.s))
  const cant = zona.find((t) => t.x > 500 && /^\d+$/.test(t.s))
  const texto = zona.filter((t) => t.x >= 290 && t.x < 500 && t !== cant)
  // Viñetas: cada "⦁" abre un campo; las líneas sin viñeta continúan el anterior o son el título
  const bullets = texto.filter((t) => t.s === '⦁').map((t) => t.y)
  const resto = lineas(texto.filter((t) => t.s !== '⦁'))
  const filasY = [...new Set(texto.filter((t) => t.s !== '⦁').map((t) => Math.round(t.y)))]
  void filasY
  const titulo: string[] = []
  const campos: Record<string, string> = {}
  let ultimo: string | null = null
  // Recorre de nuevo con la altura para saber si la línea lleva viñeta
  const filas: { y: number; txt: string }[] = []
  for (const t of texto.filter((x) => x.s !== '⦁').sort((a, b) => b.y - a.y || a.x - b.x)) {
    const f = filas.find((r) => Math.abs(r.y - t.y) <= 2)
    if (f) f.txt += ' ' + t.s
    else filas.push({ y: t.y, txt: t.s })
  }
  for (const f of filas) {
    const conVineta = bullets.some((y) => Math.abs(y - f.y) <= 2)
    const m = f.txt.match(/^([^:]{2,40}):\s*(.*)$/)
    if (conVineta && m) {
      ultimo = m[1].trim().toLowerCase()
      campos[ultimo] = m[2].trim()
    } else if (ultimo) {
      campos[ultimo] += ' ' + f.txt
    } else {
      titulo.push(f.txt)
    }
  }
  void resto
  return {
    posicion: pos?.s.toUpperCase() ?? '',
    cantidad: cant ? Number(cant.s) : 1,
    descripcion: titulo.join(' ').replace(/\s+/g, ' ').trim() || 'Ventana',
    campos,
  }
}

/** Columnas de la tabla según las x de su encabezado. */
function columnas(textos: Texto[], yEncabezado: number) {
  const enc = textos.filter((t) => Math.abs(t.y - yEncabezado) <= 2)
  const x = (re: RegExp, def: number) => enc.find((t) => re.test(t.s))?.x ?? def
  const xs = {
    ref: x(/^Referencia$/i, 27), desc: x(/^Descripci/i, 84), color: x(/^Color$/i, 212), pos: x(/^Posici/i, 274),
    ud: x(/^Ud$/i, 327), ancho: x(/^Ancho$/i, 345), alto: x(/^Alto$/i, 381), corte: x(/^Corte$/i, 488),
  }
  const medio = (a: number, b: number) => (a + b) / 2
  return {
    limites: {
      desc: medio(xs.ref, xs.desc), color: medio(xs.desc, xs.color), pos: medio(xs.color, xs.pos),
      ud: medio(xs.pos, xs.ud), ancho: medio(xs.ud, xs.ancho), alto: medio(xs.ancho, xs.alto), corte: medio(xs.alto, xs.corte),
    },
  }
}

type Columna = 'ref' | 'desc' | 'color' | 'pos' | 'ud' | 'ancho' | 'alto' | 'corte'

function columnaDe(x: number, l: ReturnType<typeof columnas>['limites']): Columna {
  if (x < l.desc) return 'ref'
  if (x < l.color) return 'desc'
  if (x < l.pos) return 'color'
  if (x < l.ud) return 'pos'
  if (x < l.ancho) return 'ud'
  if (x < l.alto) return 'ancho'
  if (x < l.corte) return 'alto'
  return 'corte'
}

const COLORES_SEPARADOR = ['Negro', 'Bronce', 'Mate']

function leerTermopanel(m: MaterialListado, separadores: MaterialListado[]): TermopanelListado | null {
  const c = m.descripcion.match(/(\d+(?:[.,]\d+)?)\s*\+\s*(\d+(?:[.,]\d+)?)\s*\+\s*(\d+(?:[.,]\d+)?)/)
  if (!c || !/termopanel|dvh/i.test(`${m.descripcion} ${m.referencia}`)) return null
  const tipoTxt = m.descripcion.replace(/.*\d\s*\+\s*\d+(?:[.,]\d+)?\s*\+\s*\d+(?:[.,]\d+)?/, '').trim()
  const tipo = tipoTxt ? tipoTxt.charAt(0).toUpperCase() + tipoTxt.slice(1).toLowerCase() : 'Incoloro'
  const espSep = Math.round(numero(c[2]))
  const sep = separadores.find((s) => s.descripcion.includes(`${espSep}mm`) || s.descripcion.includes(`${espSep} mm`)) ?? separadores[0]
  const color = COLORES_SEPARADOR.find((k) => sep?.color.toUpperCase().includes(k.toUpperCase())) ?? 'Mate'
  return {
    composicion: `${c[1]}+${c[2]}+${c[3]}`,
    cristal1: { tipo, espesor: numero(c[1]) },
    cristal2: { tipo, espesor: numero(c[3]) },
    separador: { espesor: espSep, color },
    ancho: m.ancho, alto: m.alto, cantidad: m.cantidad,
  }
}

export async function leerListadoMontaje(datos: Uint8Array): Promise<ListadoMontaje> {
  const paginas = await textosPorPagina(datos)
  const avisos: string[] = []
  let numeroPres: string | null = null
  let cliente: string | null = null
  let obra: string | null = null
  const ventanas: VentanaListado[] = []
  let actual: VentanaListado | null = null
  let seccion: SeccionListado | null = null
  let limites: ReturnType<typeof columnas>['limites'] | null = null

  for (const textos of paginas) {
    const buscar = (re: RegExp) => textos.find((t) => re.test(t.s))
    if (!numeroPres) {
      const n = buscar(/^NUMERO:$/i)
      const v = n && textos.find((t) => Math.abs(t.y - n.y) <= 2 && t.x > n.x)
      if (v) numeroPres = v.s
      const cli = textos.find((t) => /^\d+\s+\S/.test(t.s) && t.x > 200 && t.y > 690)
      if (cli) cliente = cli.s.replace(/^\d+\s+/, '').trim()
      const o = buscar(/^OBRA:/i)
      if (o) obra = o.s.replace(/^OBRA:/i, '').trim() || null
    }

    const cab = buscar(/^CANTIDAD$/)
    const enc = buscar(/^Referencia$/)
    if (cab && enc) {
      const h = leerCabeceraVentana(textos, cab.y, enc.y)
      actual = {
        indice: ventanas.length + 1, posicion: h.posicion || `V${ventanas.length + 1}`, descripcion: h.descripcion,
        fabricante: h.campos['fabricante'] ?? null, serie: h.campos['serie'] ?? null, color: h.campos['color'] ?? null,
        medida: h.campos['medida'] ?? null, superficie: h.campos['superficie']?.replace(/\s+/g, ' ') ?? null,
        cantidad: h.cantidad, materiales: [], termopaneles: [], horasFabricacion: null, horasInstalacion: null,
      }
      ventanas.push(actual)
      limites = columnas(textos, enc.y).limites
      seccion = null
    }
    if (!actual || !limites) continue

    // Zona de la tabla: bajo el encabezado (o toda la página si es continuación), sin pie ni total
    const yTope = enc ? enc.y - 3 : Infinity
    const tabla = textos.filter((t) => t.y < yTope && !/^(OBRA:|Página nº|SILICONA)/i.test(t.s) && !/^Operario:|^Fecha (inicio|final):|^Total horas:/.test(t.s))

    // Encabezados de sección, ordenados de arriba hacia abajo
    const cortes = tabla.filter((t) => SECCIONES[t.s.toLowerCase()]).map((t) => ({ y: t.y, s: SECCIONES[t.s.toLowerCase()] }))
    const seccionEn = (y: number): SeccionListado | null => {
      let s = seccion
      for (const c of cortes) if (y < c.y) s = c.s
      return s
    }
    const celdas = tabla.filter((t) => !SECCIONES[t.s.toLowerCase()])

    // Filas: cada número en la columna Ud es una fila; los demás textos van a la fila más cercana de su sección
    const anclas = celdas.filter((t) => columnaDe(t.x, limites!) === 'ud' && esNumero(t.s))
      .map((t) => ({ y: t.y, seccion: seccionEn(t.y), textos: [] as { t: Texto; col: Columna }[], ud: numero(t.s) }))
    for (const t of celdas) {
      const col = columnaDe(t.x, limites)
      if (col === 'ud' && esNumero(t.s)) continue
      const s = seccionEn(t.y)
      let mejor: (typeof anclas)[number] | null = null
      for (const a of anclas) {
        if (a.seccion !== s) continue
        if (!mejor || Math.abs(a.y - t.y) < Math.abs(mejor.y - t.y)) mejor = a
      }
      if (mejor && Math.abs(mejor.y - t.y) < 14) mejor.textos.push({ t, col })
    }
    for (const a of anclas) {
      if (!a.seccion) continue
      const de = (c: Columna, sep = ' ') => a.textos.filter((x) => x.col === c).sort((p, q) => q.t.y - p.t.y || p.t.x - q.t.x).map((x) => x.t.s).join(sep).trim()
      const nums = (c: Columna) => a.textos.filter((x) => x.col === c && esNumero(x.t.s)).sort((p, q) => p.t.x - q.t.x).map((x) => numero(x.t.s))
      const corte = nums('corte')
      actual.materiales.push({
        seccion: a.seccion,
        referencia: de('ref', ''),
        descripcion: de('desc').replace(/\s+/g, ' '),
        color: de('color').replace(/\s+/g, ' '),
        posicion: de('pos'),
        cantidad: a.ud,
        ancho: nums('ancho')[0] ?? 0,
        alto: nums('alto')[0] ?? 0,
        angulos: corte.length >= 2 ? [corte[0], corte[1]] : null,
      })
    }
    if (cortes.length) seccion = cortes[cortes.length - 1].s
  }

  for (const v of ventanas) {
    const seps = v.materiales.filter((m) => /separador/i.test(m.descripcion))
    v.termopaneles = v.materiales.filter((m) => m.seccion === 'vidrios')
      .map((m) => leerTermopanel(m, seps)).filter((t): t is TermopanelListado => !!t)
    const mo = v.materiales.filter((m) => m.seccion === 'mano_obra')
    const fab = mo.filter((m) => /fabricaci/i.test(m.descripcion))
    const ins = mo.filter((m) => /instalaci|montaje/i.test(m.descripcion))
    v.horasFabricacion = fab.length ? fab.reduce((s, m) => s + m.cantidad, 0) : null
    v.horasInstalacion = ins.length ? ins.reduce((s, m) => s + m.cantidad, 0) : null
  }

  const todo = ventanas.map((v) => `${v.fabricante} ${v.serie}`).join(' ').toLowerCase()
  const linea = /veratec|pvc|rehau|elegans|sliding|kömmerling|kommerling/.test(todo) ? 'pvc' : /sodal|alumin|serie \d{2}|al ?\d{2}/.test(todo) ? 'aluminio' : null
  if (!ventanas.length) avisos.push('No se encontraron ventanas. ¿Es el Listado de montaje de WinPerfil?')
  for (const v of ventanas) {
    if (!v.materiales.some((m) => m.seccion === 'perfiles')) avisos.push(`${v.posicion}: no se leyeron perfiles.`)
  }
  return { numero: numeroPres, cliente, obra, ventanas, linea, avisos }
}
