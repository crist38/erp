// Órdenes de fabricación propias (MODO_FABRICACION=propio).
// Arma las órdenes a partir de una venta del cotizador (termopaneles, monolíticos), de las medidas
// de una obra o del Listado de montaje de WinPerfil, y lleva el avance de cada orden de trabajo:
// iniciar, pausar y terminar. Al terminar la última OT de una venta, la venta queda lista para entrega.

import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { getDb, schema } from '@/lib/db'
import type { EstadoOt, TipoOf } from '@/lib/db/schema'
import { PRECIOS_VIDRIOS } from '@/lib/cotizador/data/vidrios'
import { getGlassOdooName } from '@/lib/cotizador/odoo-sales'
import type { VentanaListado } from './listado'

type Db = ReturnType<typeof getDb>
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

// ---------- Planes: qué OFs, OTs y componentes lleva cada producto ----------

export interface ItemTermopanel {
  label?: string
  cantidad: number
  ancho: number
  alto: number
  cristal1: { tipo: string; espesor: number }
  cristal2: { tipo: string; espesor: number }
  separador: { espesor: number; color: string }
  pulido?: boolean
  micropersiana?: boolean
  palillaje?: boolean
  palillajeColor?: string
  palillajeHorizontales?: number
  palillajeVerticales?: number
  conForma?: boolean
}

export interface ItemMonolitico {
  label?: string
  cantidad: number
  ancho: number
  alto: number
  cristal: { tipo: string; espesor: number }
}

interface ComponentePlan {
  codigo?: string | null
  /** Códigos de bodega a probar, en orden; el primero que exista enlaza el producto */
  buscar?: string[]
  /** Prefijo de código de proveedor (perfiles WinPerfil): enlaza si un solo producto lo usa */
  prefijo?: string
  descripcion: string
  cantidad: number
  unidad: string
  nota?: string | null
}

export interface PlanOf {
  tipo: TipoOf
  posicion: string
  descripcion: string
  cantidad: number
  horasPrevistas?: number | null
  ventaLineaId?: number | null
  detalle: unknown
  componentes: ComponentePlan[]
  ots: { taller: string; nombre: string; minutos: number }[]
}

const r3 = (n: number) => Math.round(n * 1000) / 1000

function codigoPlancha(tipo: string, espesor: number): string[] {
  const v = PRECIOS_VIDRIOS.find((p) => p.tipo.toLowerCase() === tipo.toLowerCase() && p.espesor === espesor)
  return v ? [`PLN-${v.codigo}`] : []
}

export function planTermopanel(item: ItemTermopanel, cliente: string, i: number, ventaLineaId?: number | null): PlanOf {
  const pos = item.label || `V${i + 1}`
  const c1 = getGlassOdooName(item.cristal1.tipo, item.cristal1.espesor)
  const c2 = getGlassOdooName(item.cristal2.tipo, item.cristal2.espesor)
  const sep = `Sep: ${item.separador.espesor}mm ${item.separador.color}`
  const desc = [`[${pos}]`, `Termopanel ${item.ancho} x ${item.alto} mm`, `C1: ${c1}`, `C2: ${c2}`, sep]
  if (item.pulido) desc.push('Pulido')
  if (item.micropersiana) desc.push('Micropersiana')
  const palillaje = item.palillaje ? `Palillaje: ${item.palillajeColor || 'Blanco'} H:${item.palillajeHorizontales || 0} V:${item.palillajeVerticales || 0}` : null
  if (palillaje) desc.push(palillaje)
  if (item.conForma) desc.push('Con Forma: SI')

  const cli = cliente ? `${cliente} | ` : ''
  const corte = [`[${pos}] ${cli}Corte Vidrio | ${item.ancho} x ${item.alto} mm`, `C1: ${c1}`, `C2: ${c2}`]
  if (item.conForma) corte.push('Con Forma (Plantilla)')
  const termo = [`[${pos}] ${cli}Termopanel | ${item.ancho} x ${item.alto} mm`, `C1: ${c1}`, `C2: ${c2}`, sep]
  if (palillaje) termo.push(palillaje)
  if (item.conForma) termo.push('Con Forma (Plantilla)')

  const m2 = r3((item.ancho / 1000) * (item.alto / 1000) * item.cantidad)
  const ml = r3((2 * (item.ancho + item.alto) / 1000) * item.cantidad)
  const medida = `${item.cantidad} × ${item.ancho} x ${item.alto} mm`
  const componentes: ComponentePlan[] = [
    { buscar: codigoPlancha(item.cristal1.tipo, item.cristal1.espesor), descripcion: c1, cantidad: m2, unidad: 'm²', nota: medida },
    { buscar: codigoPlancha(item.cristal2.tipo, item.cristal2.espesor), descripcion: c2, cantidad: m2, unidad: 'm²', nota: medida },
    { buscar: [`SEP-${item.separador.espesor}-${item.separador.color.toUpperCase()}`], descripcion: `Separador ${item.separador.espesor} mm ${item.separador.color}`, cantidad: ml, unidad: 'Metro' },
    { buscar: [`ESC-${item.separador.espesor}`], descripcion: `Escuadra porta sal ${item.separador.espesor - 0.5}`, cantidad: 4 * item.cantidad, unidad: 'Unidad' },
    { descripcion: 'Hotmelt', cantidad: ml, unidad: 'Metro' },
    { descripcion: 'Sal deshidratante', cantidad: ml, unidad: 'Metro' },
    { descripcion: 'Butilo', cantidad: ml, unidad: 'Metro' },
  ]
  if (item.pulido) componentes.push({ descripcion: 'Pulido', cantidad: ml, unidad: 'Metro' })
  return {
    tipo: 'termopanel', posicion: pos, descripcion: desc.join(' | '), cantidad: item.cantidad,
    ventaLineaId, detalle: item, componentes,
    ots: [
      { taller: 'CVID', nombre: corte.join(' | '), minutos: 60 },
      { taller: 'TERMO', nombre: termo.join(' | '), minutos: 60 },
    ],
  }
}

export function planMonolitico(item: ItemMonolitico, cliente: string, i: number, ventaLineaId?: number | null): PlanOf {
  const pos = item.label || `V${i + 1}`
  const cristal = `Cristal: ${item.cristal.tipo} ${item.cristal.espesor}mm`
  const m2 = r3((item.ancho / 1000) * (item.alto / 1000) * item.cantidad)
  return {
    tipo: 'monolitico', posicion: pos, descripcion: `[${pos}] Monolítico ${item.ancho} x ${item.alto} mm | ${cristal}`,
    cantidad: item.cantidad, ventaLineaId, detalle: item,
    componentes: [{
      buscar: codigoPlancha(item.cristal.tipo, item.cristal.espesor), descripcion: getGlassOdooName(item.cristal.tipo, item.cristal.espesor),
      cantidad: m2, unidad: 'm²', nota: `${item.cantidad} × ${item.ancho} x ${item.alto} mm`,
    }],
    ots: [{ taller: 'CVID', nombre: `[${pos}] ${cliente ? `${cliente} | ` : ''}Monolítico | ${item.ancho} x ${item.alto} mm | ${cristal}`, minutos: 15 }],
  }
}

/** Una ventana del Listado: su OF (PVC en 3 talleres, aluminio en 1) y una OF por cada termopanel. */
export function planVentana(v: VentanaListado, linea: 'pvc' | 'aluminio', cliente: string, ventaLineaId?: number | null): PlanOf[] {
  const cli = cliente ? `${cliente} | ` : ''
  const medida = v.medida ? ` | ${v.medida}` : ''
  const base = `[${v.posicion}] ${v.descripcion}${v.serie ? ` | ${v.serie}` : ''}${v.color ? ` | ${v.color}` : ''}${medida}`
  const minutos = Math.round((v.horasFabricacion ?? 1) * 60 * v.cantidad)
  const componentes: ComponentePlan[] = v.materiales
    .filter((m) => m.seccion === 'perfiles' || m.seccion === 'accesorios')
    .map((m) => {
      const largo = m.seccion === 'perfiles' && m.ancho > 0
      const nota = largo
        ? [`${m.cantidad} × ${m.ancho} mm`, m.posicion, m.angulos ? `${m.angulos[0]}°/${m.angulos[1]}°` : ''].filter(Boolean).join(', ')
        : m.ancho > 0 ? `${m.ancho} m` : null
      return {
        codigo: m.referencia || null, buscar: m.referencia ? [m.referencia] : [], prefijo: m.referencia || undefined,
        descripcion: [m.descripcion, m.color && !/^SIN TRATAR/i.test(m.color) ? m.color : ''].filter(Boolean).join(' · '),
        // Perfiles en metros (cantidad × largo); accesorios en unidades o en metros si WinPerfil da largo
        cantidad: largo ? r3(m.cantidad * m.ancho / 1000 * v.cantidad) : r3((m.ancho > 0 ? m.ancho : m.cantidad) * v.cantidad),
        unidad: largo || m.ancho > 0 ? 'Metro' : 'Unidad',
        nota,
      }
    })
  const ots = linea === 'pvc'
    ? [
        { taller: 'PVC1', nombre: `[${v.posicion}] ${cli}Corte Perfiles${medida}`, minutos: Math.round(minutos * 0.4) },
        { taller: 'PVC2', nombre: `[${v.posicion}] ${cli}Armado${medida}`, minutos: Math.round(minutos * 0.35) },
        { taller: 'PVC3', nombre: `[${v.posicion}] ${cli}Armado Final${medida}`, minutos: Math.round(minutos * 0.25) },
      ]
    : [{ taller: 'ALU', nombre: `[${v.posicion}] ${cli}${v.descripcion}${medida}`, minutos }]
  const ventana: PlanOf = {
    tipo: linea === 'pvc' ? 'ventana_pvc' : 'ventana_aluminio', posicion: v.posicion, descripcion: base,
    cantidad: v.cantidad, horasPrevistas: v.horasFabricacion != null ? r3(v.horasFabricacion * v.cantidad) : null,
    ventaLineaId, detalle: v, componentes, ots,
  }
  const termos = v.termopaneles.map((t, k) => planTermopanel({
    label: v.termopaneles.length > 1 ? `${v.posicion}.${k + 1}` : v.posicion,
    cantidad: t.cantidad * v.cantidad, ancho: t.ancho, alto: t.alto,
    cristal1: t.cristal1, cristal2: t.cristal2, separador: t.separador,
  }, cliente, k, ventaLineaId))
  return [ventana, ...termos]
}

// ---------- Crear ----------

async function productosPorCodigo(tx: Tx, planes: PlanOf[]) {
  const exactos = [...new Set(planes.flatMap((p) => p.componentes.flatMap((c) => c.buscar ?? [])))]
  const prefijos = [...new Set(planes.flatMap((p) => p.componentes.map((c) => c.prefijo).filter((x): x is string => !!x)))]
  const mapa = new Map<string, number>()
  if (exactos.length) {
    for (const p of await tx.select({ id: schema.productos.id, codigo: schema.productos.codigo }).from(schema.productos)
      .where(inArray(schema.productos.codigo, exactos))) mapa.set(p.codigo!, p.id)
  }
  const porPrefijo = new Map<string, number>()
  if (prefijos.length) {
    const filas = await tx.select({ id: schema.productos.id, codigo: schema.productos.codigo }).from(schema.productos)
      .where(sql`${schema.productos.codigo} like any (array[${sql.join(prefijos.map((p) => sql`${p.replace(/[%_]/g, '') + '%'}`), sql`, `)}])`)
    for (const pre of prefijos) {
      const m = filas.filter((f) => f.codigo?.startsWith(pre))
      if (m.length === 1) porPrefijo.set(pre, m[0].id)
    }
  }
  return (c: ComponentePlan) => {
    for (const k of c.buscar ?? []) if (mapa.has(k)) return mapa.get(k)!
    return c.prefijo ? porPrefijo.get(c.prefijo) ?? null : null
  }
}

export async function crearOrdenes(opciones: {
  planes: PlanOf[]; ventaId?: number | null; cliente?: string | null; usuarioId?: number | null
}): Promise<{ id: number; numero: string }[]> {
  const { planes } = opciones
  if (!planes.length) return []
  return getDb().transaction(async (tx) => {
    const talleres = await tx.select().from(schema.talleres)
    const tallerId = (codigo: string) => {
      const t = talleres.find((x) => x.codigo === codigo)
      if (!t) throw new Error(`Falta el taller ${codigo}. Ejecute las migraciones.`)
      return t.id
    }
    const producto = await productosPorCodigo(tx, planes)
    const creadas: { id: number; numero: string }[] = []
    for (const p of planes) {
      const [{ n }] = await tx.execute<{ n: string }>(sql`select nextval('ordenes_fabricacion_numero_seq') as n`) as unknown as { n: string }[]
      const numero = `OF/${String(n).padStart(5, '0')}`
      const [of] = await tx.insert(schema.ordenesFabricacion).values({
        numero, tipo: p.tipo, ventaId: opciones.ventaId ?? null, ventaLineaId: p.ventaLineaId ?? null,
        posicion: p.posicion, cliente: opciones.cliente ?? null, descripcion: p.descripcion,
        cantidad: String(p.cantidad), horasPrevistas: p.horasPrevistas != null ? String(p.horasPrevistas) : null,
        detalle: p.detalle as object, creadoPor: opciones.usuarioId ?? null,
      }).returning({ id: schema.ordenesFabricacion.id })
      if (p.componentes.length) {
        await tx.insert(schema.ofComponentes).values(p.componentes.map((c, k) => ({
          ofId: of.id, productoId: producto(c), codigo: c.codigo ?? c.buscar?.[0] ?? null, descripcion: c.descripcion,
          cantidad: String(c.cantidad), unidad: c.unidad, nota: c.nota ?? null, secuencia: (k + 1) * 10,
        })))
      }
      await tx.insert(schema.ordenesTrabajo).values(p.ots.map((o, k) => ({
        ofId: of.id, tallerId: tallerId(o.taller), secuencia: (k + 1) * 10, nombre: o.nombre,
        estado: (k === 0 ? 'lista' : 'espera') as EstadoOt, cantidad: String(p.cantidad), duracionPrevista: String(o.minutos),
      })))
      creadas.push({ id: of.id, numero })
    }
    return creadas
  })
}

// ---------- Avance de las órdenes de trabajo ----------

export class ErrorFabricacion extends Error {}

async function otParaActualizar(tx: Tx, otId: number) {
  const [ot] = await tx.select().from(schema.ordenesTrabajo).where(eq(schema.ordenesTrabajo.id, otId)).for('update').limit(1)
  if (!ot) throw new ErrorFabricacion('Orden de trabajo no encontrada.')
  return ot
}

async function cerrarTiempos(tx: Tx, otId: number, usuarioId?: number | null) {
  await tx.update(schema.otTiempos).set({ fin: new Date() })
    .where(and(eq(schema.otTiempos.otId, otId), isNull(schema.otTiempos.fin),
      ...(usuarioId != null ? [eq(schema.otTiempos.usuarioId, usuarioId)] : [])))
}

export async function iniciarOt(otId: number, usuarioId: number | null) {
  await getDb().transaction(async (tx) => {
    const ot = await otParaActualizar(tx, otId)
    if (ot.estado === 'terminada' || ot.estado === 'cancelada') throw new ErrorFabricacion('La orden de trabajo ya está cerrada.')
    const abierto = await tx.select({ id: schema.otTiempos.id }).from(schema.otTiempos)
      .where(and(eq(schema.otTiempos.otId, otId), isNull(schema.otTiempos.fin),
        usuarioId != null ? eq(schema.otTiempos.usuarioId, usuarioId) : isNull(schema.otTiempos.usuarioId))).limit(1)
    if (!abierto.length) await tx.insert(schema.otTiempos).values({ otId, usuarioId })
    await tx.update(schema.ordenesTrabajo).set({ estado: 'en_curso', iniciadaEn: ot.iniciadaEn ?? new Date() })
      .where(eq(schema.ordenesTrabajo.id, otId))
    await tx.update(schema.ordenesFabricacion).set({ estado: 'en_curso' })
      .where(and(eq(schema.ordenesFabricacion.id, ot.ofId), eq(schema.ordenesFabricacion.estado, 'confirmada')))
  })
}

export async function pausarOt(otId: number, usuarioId: number | null) {
  await getDb().transaction(async (tx) => {
    const ot = await otParaActualizar(tx, otId)
    if (ot.estado !== 'en_curso') return
    await cerrarTiempos(tx, otId, usuarioId)
    const quedan = await tx.select({ id: schema.otTiempos.id }).from(schema.otTiempos)
      .where(and(eq(schema.otTiempos.otId, otId), isNull(schema.otTiempos.fin))).limit(1)
    if (!quedan.length) await tx.update(schema.ordenesTrabajo).set({ estado: 'pausada' }).where(eq(schema.ordenesTrabajo.id, otId))
  })
}

/**
 * Termina la OT con la cantidad hecha. Deja lista la siguiente OT de la misma OF; si era la última,
 * termina la OF, y si la venta ya no tiene OFs abiertas, la venta queda lista para entrega.
 */
export async function terminarOt(otId: number, usuarioId: number | null, cantidad?: number) {
  const resultado = await getDb().transaction(async (tx) => {
    const ot = await otParaActualizar(tx, otId)
    if (ot.estado === 'terminada') return { ofTerminada: false, ventaLista: null as number | null }
    if (ot.estado === 'cancelada') throw new ErrorFabricacion('La orden de trabajo está cancelada.')
    await cerrarTiempos(tx, otId)
    const ahora = new Date()
    await tx.update(schema.ordenesTrabajo).set({
      estado: 'terminada', terminadaEn: ahora, terminadaPor: usuarioId, iniciadaEn: ot.iniciadaEn ?? ahora,
      cantidadHecha: String(cantidad != null && cantidad >= 0 ? cantidad : Number(ot.cantidad)),
    }).where(eq(schema.ordenesTrabajo.id, otId))

    const hermanas = await tx.select().from(schema.ordenesTrabajo).where(eq(schema.ordenesTrabajo.ofId, ot.ofId))
      .orderBy(asc(schema.ordenesTrabajo.secuencia), asc(schema.ordenesTrabajo.id))
    const siguiente = hermanas.find((h) => h.id !== otId && h.estado === 'espera' && h.secuencia > ot.secuencia)
      ?? hermanas.find((h) => h.id !== otId && h.estado === 'espera')
    if (siguiente) await tx.update(schema.ordenesTrabajo).set({ estado: 'lista' }).where(eq(schema.ordenesTrabajo.id, siguiente.id))

    const abiertas = hermanas.filter((h) => h.id !== otId && h.estado !== 'terminada' && h.estado !== 'cancelada')
    if (abiertas.length) {
      await tx.update(schema.ordenesFabricacion).set({ estado: 'en_curso' }).where(eq(schema.ordenesFabricacion.id, ot.ofId))
      return { ofTerminada: false, ventaLista: null }
    }
    const [of] = await tx.update(schema.ordenesFabricacion).set({ estado: 'terminada', terminadaEn: ahora })
      .where(eq(schema.ordenesFabricacion.id, ot.ofId)).returning({ ventaId: schema.ordenesFabricacion.ventaId })
    if (!of?.ventaId) return { ofTerminada: true, ventaLista: null }
    const pendientes = await tx.select({ id: schema.ordenesFabricacion.id }).from(schema.ordenesFabricacion)
      .where(and(eq(schema.ordenesFabricacion.ventaId, of.ventaId), inArray(schema.ordenesFabricacion.estado, ['confirmada', 'en_curso']))).limit(1)
    return { ofTerminada: true, ventaLista: pendientes.length ? null : of.ventaId }
  })
  if (resultado.ventaLista) {
    const { cambiarEstado } = await import('@/lib/ventas/servicio')
    try {
      await cambiarEstado(resultado.ventaLista, 'lista_entrega', usuarioId, ['confirmada', 'en_fabricacion'])
    } catch { /* la venta ya avanzó o se canceló */ }
  }
  return resultado
}

/** Cancela una OF y sus OTs abiertas. */
export async function cancelarOf(ofId: number) {
  await getDb().transaction(async (tx) => {
    const ots = await tx.select({ id: schema.ordenesTrabajo.id }).from(schema.ordenesTrabajo).where(eq(schema.ordenesTrabajo.ofId, ofId))
    for (const o of ots) await cerrarTiempos(tx, o.id)
    await tx.update(schema.ordenesTrabajo).set({ estado: 'cancelada' })
      .where(and(eq(schema.ordenesTrabajo.ofId, ofId), inArray(schema.ordenesTrabajo.estado, ['espera', 'lista', 'en_curso', 'pausada'])))
    await tx.update(schema.ordenesFabricacion).set({ estado: 'cancelada' })
      .where(and(eq(schema.ordenesFabricacion.id, ofId), inArray(schema.ordenesFabricacion.estado, ['confirmada', 'en_curso'])))
  })
}

export async function registrarMerma(m: { ofId: number; otId?: number | null; componenteId?: number | null; cantidad: number; usuarioId: number | null }) {
  if (!(m.cantidad > 0)) return
  const db = getDb()
  const [c] = m.componenteId
    ? await db.select().from(schema.ofComponentes).where(and(eq(schema.ofComponentes.id, m.componenteId), eq(schema.ofComponentes.ofId, m.ofId))).limit(1)
    : []
  if (!c) throw new ErrorFabricacion('Componente no encontrado en la orden.')
  await db.insert(schema.ofMermas).values({
    ofId: m.ofId, otId: m.otId ?? null, componenteId: c.id, productoId: c.productoId, descripcion: c.descripcion,
    cantidad: String(m.cantidad), unidad: c.unidad, usuarioId: m.usuarioId,
  })
}

/** Minutos trabajados en cada OT (suma de sus tramos; el tramo abierto cuenta hasta ahora). */
export async function minutosTrabajados(otIds: number[]): Promise<Map<number, { minutos: number; trabajando: number[] }>> {
  const mapa = new Map<number, { minutos: number; trabajando: number[] }>()
  if (!otIds.length) return mapa
  const filas = await getDb().select().from(schema.otTiempos).where(inArray(schema.otTiempos.otId, otIds))
  const ahora = Date.now()
  for (const f of filas) {
    const e = mapa.get(f.otId) ?? { minutos: 0, trabajando: [] }
    e.minutos += ((f.fin?.getTime() ?? ahora) - f.inicio.getTime()) / 60000
    if (!f.fin && f.usuarioId != null) e.trabajando.push(f.usuarioId)
    mapa.set(f.otId, e)
  }
  return mapa
}
