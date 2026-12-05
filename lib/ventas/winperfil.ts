// Lectura del presupuesto PDF de WinPerfil (FastReport). El texto sale en orden de lectura,
// con las etiquetas de los totales después de su valor. Ejemplo revisado: A/46 - 1 (aluminio SODAL).

export interface VentanaPresupuesto {
  posicion: number
  descripcion: string
  fabricante: string | null
  serie: string | null
  color: string | null
  medida: string | null
  superficie: string | null
  cantidad: number
  valorNeto: number
  totalNeto: number
}

export interface PresupuestoWinperfil {
  numero: string | null
  fecha: string | null // AAAA-MM-DD
  cliente: string | null
  obra: string | null
  ventanas: VentanaPresupuesto[]
  neto: number | null
  descuento: number | null
  iva: number | null
  total: number | null
  cantidadVentanas: number | null
  /** Línea adivinada por el texto: PVC (Veratec, Rehau...) o aluminio; null si no se sabe */
  linea: 'pvc' | 'aluminio' | null
  avisos: string[]
}

const PESOS = /^([\d.]+) CLP\$$/
const pesos = (t: string) => Number(t.replace(/\./g, '')) || 0

export async function textoDePdf(datos: Uint8Array): Promise<string[]> {
  const { extractText, getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(datos)
  const { text } = await extractText(pdf, { mergePages: false })
  return text
}

export function leerPresupuesto(paginas: string[]): PresupuestoWinperfil {
  const lineas = paginas.join('\n').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const avisos: string[] = []

  const valorDe = (etiqueta: RegExp) => {
    const l = lineas.find((x) => etiqueta.test(x))
    return l ? l.replace(etiqueta, '').trim() || null : null
  }
  const numero = valorDe(/^PRESUPUESTO N[º°o]\.?:?/i)
  const fechaTxt = valorDe(/^FECHA:/i)
  const f = fechaTxt?.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  const fecha = f ? `${f[3]}-${f[2].padStart(2, '0')}-${f[1].padStart(2, '0')}` : null

  // Cliente: la línea "código NOMBRE" que sigue a "OBRA:" (WinPerfil antepone el código del cliente)
  let cliente: string | null = null
  let obra: string | null = null
  const iObra = lineas.findIndex((x) => /^OBRA:/i.test(x))
  if (iObra >= 0) {
    const resto = lineas[iObra].replace(/^OBRA:/i, '').trim()
    if (resto) obra = resto
    const sig = lineas[iObra + 1]
    const m = sig?.match(/^\d+\s+(.+)$/)
    if (m) cliente = m[1].trim()
  }

  // Totales: el valor va en la línea anterior a su etiqueta
  const antesDe = (etiqueta: RegExp) => {
    const i = lineas.findIndex((x) => etiqueta.test(x))
    if (i <= 0) return null
    const m = lineas[i - 1].match(PESOS)
    return m ? pesos(m[1]) : null
  }
  const neto = antesDe(/^Suma Total Neto$/i)
  const descuento = antesDe(/% Dto\.?$/i)
  const iva = antesDe(/% I\.?V\.?A\.?$/i)
  const total = antesDe(/^Total Presupuesto con IVA$/i)
  const iCant = lineas.findIndex((x) => /^Cantidad Total de Ventanas$/i.test(x))
  const cantidadVentanas = iCant > 0 && /^\d+$/.test(lineas[iCant - 1]) ? Number(lineas[iCant - 1]) : null

  // Ventanas: título, viñetas "⦁ Campo: valor" (con continuaciones) y la línea "uds valor CLP$ total CLP$"
  const ventanas: VentanaPresupuesto[] = []
  let actual: { titulo: string; campos: Record<string, string>; ultimo: string | null } | null = null
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i]
    const precio = l.match(/^(\d+) ([\d.]+) CLP\$ ([\d.]+) CLP\$$/)
    if (precio && actual) {
      const c = actual.campos
      ventanas.push({
        posicion: ventanas.length + 1,
        descripcion: actual.titulo,
        fabricante: c['fabricante'] ?? null,
        serie: c['serie'] ?? null,
        color: c['color'] ?? null,
        medida: c['medida'] ?? null,
        superficie: c['superficie'] ?? null,
        cantidad: Number(precio[1]),
        valorNeto: pesos(precio[2]),
        totalNeto: pesos(precio[3]),
      })
      actual = null
      continue
    }
    const vineta = l.match(/^⦁\s*([^:]+):\s*(.*)$/)
    if (vineta) {
      if (!actual) {
        // Viñeta sin título: el título es la línea anterior
        actual = { titulo: lineas[i - 1] ?? 'Ventana', campos: {}, ultimo: null }
      }
      const clave = vineta[1].trim().toLowerCase()
      actual.campos[clave] = vineta[2].trim()
      actual.ultimo = clave
      continue
    }
    if (actual?.ultimo && !/^(TIPO|Página)\b/i.test(l) && !PESOS.test(l)) {
      // Continuación de la viñeta anterior (la superficie suele ocupar varias líneas)
      actual.campos[actual.ultimo] += ' ' + l
      continue
    }
    if (lineas[i + 1]?.startsWith('⦁') && !actual) {
      actual = { titulo: l, campos: {}, ultimo: null }
    }
  }
  for (const v of ventanas) {
    if (v.superficie) v.superficie = v.superficie.replace(/\s+×/g, ' ×').replace(/×\s+/g, '× ').replace(/\s{2,}/g, ' ')
  }

  const todo = lineas.join(' ').toLowerCase()
  const linea: PresupuestoWinperfil['linea'] = /veratec|pvc|rehau|kömmerling|kommerling/.test(todo)
    ? 'pvc'
    : /sodal|alumin|al ?\d{2}|serie \d{2}/.test(todo) ? 'aluminio' : null

  if (!ventanas.length) avisos.push('No se encontraron ventanas con precio en el PDF.')
  const suma = ventanas.reduce((s, v) => s + v.totalNeto, 0)
  if (neto !== null && Math.abs(suma - (neto + (descuento ?? 0))) > 1 && Math.abs(suma - neto) > 1) {
    avisos.push(`La suma de las ventanas (${suma.toLocaleString('es-CL')}) no coincide con el total neto del PDF (${neto.toLocaleString('es-CL')}).`)
  }
  if (cantidadVentanas !== null && cantidadVentanas !== ventanas.reduce((s, v) => s + v.cantidad, 0)) {
    avisos.push(`El PDF dice ${cantidadVentanas} ventanas y se leyeron ${ventanas.reduce((s, v) => s + v.cantidad, 0)}.`)
  }
  return { numero, fecha, cliente, obra, ventanas, neto, descuento, iva, total, cantidadVentanas, linea, avisos }
}
