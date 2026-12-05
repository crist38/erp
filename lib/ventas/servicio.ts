// Ventas propias con la misma forma de datos que OdooSalesService (sale.order / sale.order.line),
// para que las acciones y pantallas del cotizador funcionen igual con MODO_VENTAS=propio.

import { and, asc, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm'
import { getDb, schema } from '@/lib/db'
import type { EstadoVenta, TipoVenta } from '@/lib/db/schema'
import type { OrderDetail, OrderLine, OrderSearchParams, SaleOrder, SaleOrderLineInput } from '@/lib/cotizador/odoo-sales'
import { calcularTotales, estadoOdoo, estadosDesdeOdoo } from './estados'
import { registrarMensaje } from '@/lib/chatter/seguimiento'

const v = schema.ventas
const l = schema.ventaLineas

export const TIPOS_COTIZADOR: TipoVenta[] = ['termopaneles', 'monoliticos', 'formas']

export interface DatosNuevaVenta {
  tipo: TipoVenta
  clienteId: number
  vendedorId?: number | null
  oportunidadId?: number | null
  obra?: string | null
  fechaEntrega?: string | null
  referenciaExterna?: string | null
  lineas: SaleOrderLineInput[]
  /** Ítem del cotizador de cada línea, en el mismo orden */
  detalles?: unknown[]
  confirmar?: boolean
}

/** Subtotal de la línea: cantidad × precio, menos el descuento (el cotizador lo manda en 0). */
const subtotalDe = (x: SaleOrderLineInput) =>
  Math.round(x.product_uom_qty * x.price_unit * (1 - (x.discount ?? 0) / 100))

function filasLineas(ventaId: number, lineas: SaleOrderLineInput[], detalles?: unknown[]) {
  return lineas.filter((x) => !x.is_note).map((x, i) => ({
    ventaId, secuencia: i + 1,
    descripcion: x.name,
    cantidad: String(x.product_uom_qty),
    precioUnitario: String(x.price_unit),
    descuento: String(x.discount ?? 0),
    subtotal: String(subtotalDe(x)),
    anchoM: x.x_studio_ancho_m !== undefined ? String(x.x_studio_ancho_m) : null,
    altoM: x.x_studio_alto_m !== undefined ? String(x.x_studio_alto_m) : null,
    detalle: detalles?.[i] ?? null,
  }))
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0]

async function recalcularTotales(tx: Tx, ventaId: number) {
  const [r] = await tx.select({ neto: sql<string>`coalesce(sum(${l.subtotal}), 0)` }).from(l).where(eq(l.ventaId, ventaId))
  const t = calcularTotales(Number(r.neto))
  await tx.update(v).set({ neto: String(t.neto), iva: String(t.iva), total: String(t.total), actualizadoEn: new Date() })
    .where(eq(v.id, ventaId))
  return t
}

export async function crearVenta(d: DatosNuevaVenta, autorId?: number | null): Promise<{ id: number; name: string }> {
  return getDb().transaction(async (tx) => {
    const [{ n }] = await tx.execute<{ n: string }>(sql`select nextval('ventas_numero_seq') as n`)
    const numero = `S${n}`
    const [venta] = await tx.insert(v).values({
      numero, tipo: d.tipo, clienteId: d.clienteId, vendedorId: d.vendedorId ?? null,
      oportunidadId: d.oportunidadId ?? null, obra: d.obra?.trim() || null, fechaEntrega: d.fechaEntrega?.trim() || null,
      referenciaExterna: d.referenciaExterna?.trim() || null,
      estado: d.confirmar ? 'confirmada' : 'borrador', confirmadaEn: d.confirmar ? new Date() : null,
    }).returning({ id: v.id })
    const filas = filasLineas(venta.id, d.lineas, d.detalles)
    if (filas.length) await tx.insert(l).values(filas)
    await recalcularTotales(tx, venta.id)
    await registrarMensaje(tx, {
      modelo: 'venta', registroId: venta.id, tipo: 'sistema', autorId: autorId ?? null,
      cuerpo: d.confirmar ? `Venta ${numero} creada y confirmada` : `Cotización ${numero} creada`,
    })
    return { id: venta.id, name: numero }
  })
}

/** Reemplaza cliente, obra y líneas de una cotización en borrador (como el write con [5,0,0] en Odoo). */
export async function reemplazarVenta(id: number, d: Omit<DatosNuevaVenta, 'tipo'>, autorId?: number | null) {
  return getDb().transaction(async (tx) => {
    const [venta] = await tx.select().from(v).where(eq(v.id, id)).for('update').limit(1)
    if (!venta) throw new Error('Cotización no encontrada')
    if (venta.estado !== 'borrador' && venta.estado !== 'enviada') throw new Error('Solo se pueden editar cotizaciones sin confirmar.')
    await tx.update(v).set({
      clienteId: d.clienteId, obra: d.obra?.trim() || null, fechaEntrega: d.fechaEntrega?.trim() || null,
      ...(d.confirmar && { estado: 'confirmada' as const, confirmadaEn: new Date() }),
      actualizadoEn: new Date(),
    }).where(eq(v.id, id))
    await tx.delete(l).where(eq(l.ventaId, id))
    const filas = filasLineas(id, d.lineas, d.detalles)
    if (filas.length) await tx.insert(l).values(filas)
    const t = await recalcularTotales(tx, id)
    await registrarMensaje(tx, {
      modelo: 'venta', registroId: id, tipo: 'sistema', autorId: autorId ?? null,
      cuerpo: `${d.confirmar ? 'Actualizada y confirmada' : 'Actualizada'} en el cotizador (neto ${t.neto.toLocaleString('es-CL')})`,
    })
    return { id, name: venta.numero }
  })
}

export async function cambiarEstado(id: number, estado: EstadoVenta, autorId?: number | null, desde?: EstadoVenta[]) {
  return getDb().transaction(async (tx) => {
    const [venta] = await tx.select().from(v).where(eq(v.id, id)).for('update').limit(1)
    if (!venta) throw new Error('Venta no encontrada')
    if (desde && !desde.includes(venta.estado)) throw new Error('La venta no está en un estado que permita este cambio.')
    if (venta.estado === estado) return venta
    await tx.update(v).set({
      estado, actualizadoEn: new Date(),
      ...(estado === 'confirmada' && !venta.confirmadaEn && { confirmadaEn: new Date() }),
    }).where(eq(v.id, id))
    const { ESTADO_VENTA_LABELS } = await import('./estados')
    await registrarMensaje(tx, {
      modelo: 'venta', registroId: id, tipo: 'cambio', autorId: autorId ?? null,
      cambios: [{ campo: 'estado', etiqueta: 'Estado', valorAnterior: ESTADO_VENTA_LABELS[venta.estado], valorNuevo: ESTADO_VENTA_LABELS[estado] }],
    })
    return { ...venta, estado }
  })
}

// ---------- Lectura con la forma de Odoo ----------

function comoSaleOrder(x: {
  id: number; numero: string; estado: EstadoVenta; neto: string; iva: string; total: string; creadoEn: Date
  clienteId: number; clienteNombre: string; vendedorId: number | null; vendedorNombre: string | null
  obra?: string | null; fechaEntrega?: string | null; tipo: TipoVenta
}): SaleOrder & { tipo: TipoVenta } {
  const nota = [x.obra ?? '', x.fechaEntrega ? `Fecha de Entrega: ${x.fechaEntrega}` : ''].filter(Boolean).join('\n')
  return {
    id: x.id, name: x.numero, partner_id: [x.clienteId, x.clienteNombre], state: estadoOdoo(x.estado),
    amount_total: Number(x.total), amount_untaxed: Number(x.neto), amount_tax: Number(x.iva),
    date_order: x.creadoEn.toISOString().replace('T', ' ').slice(0, 19),
    user_id: x.vendedorId ? [x.vendedorId, x.vendedorNombre ?? ''] : false,
    note: nota || false, tipo: x.tipo,
  }
}

const seleccion = {
  id: v.id, numero: v.numero, estado: v.estado, neto: v.neto, iva: v.iva, total: v.total, creadoEn: v.creadoEn,
  clienteId: v.clienteId, clienteNombre: schema.contactos.nombre, vendedorId: v.vendedorId, vendedorNombre: schema.usuarios.nombre,
  obra: v.obra, fechaEntrega: v.fechaEntrega, tipo: v.tipo,
}

export async function listarVentas(params: OrderSearchParams & { tipos?: TipoVenta[]; estados?: EstadoVenta[] } = {}) {
  const { search = '', state = '', limit = 15, offset = 0, tipos = TIPOS_COTIZADOR } = params
  const filtros = [inArray(v.tipo, tipos)]
  const estados = params.estados ?? (state ? estadosDesdeOdoo(state) : null)
  if (estados) filtros.push(inArray(v.estado, estados))
  if (search.trim()) {
    const t = `%${search.trim()}%`
    filtros.push(or(ilike(v.numero, t), ilike(schema.contactos.nombre, t), ilike(v.obra, t), ilike(v.referenciaExterna, t))!)
  }
  const db = getDb()
  const where = and(...filtros)
  const [filas, [{ n }]] = await Promise.all([
    db.select(seleccion).from(v)
      .innerJoin(schema.contactos, eq(schema.contactos.id, v.clienteId))
      .leftJoin(schema.usuarios, eq(schema.usuarios.id, v.vendedorId))
      .where(where).orderBy(desc(v.id)).limit(limit).offset(offset),
    db.select({ n: count() }).from(v).innerJoin(schema.contactos, eq(schema.contactos.id, v.clienteId)).where(where),
  ])
  return { orders: filas.map(comoSaleOrder), total: n }
}

export async function detalleVenta(id: number): Promise<(OrderDetail & { tipo: TipoVenta }) | null> {
  const db = getDb()
  const [x] = await db.select(seleccion).from(v)
    .innerJoin(schema.contactos, eq(schema.contactos.id, v.clienteId))
    .leftJoin(schema.usuarios, eq(schema.usuarios.id, v.vendedorId))
    .where(eq(v.id, id)).limit(1)
  if (!x) return null
  const lineas = await db.select().from(l).where(eq(l.ventaId, id)).orderBy(asc(l.secuencia), asc(l.id))
  const order_line: OrderLine[] = lineas.map((y) => ({
    id: y.id, name: y.descripcion,
    product_uom_qty: Number(y.cantidad), price_unit: Number(y.precioUnitario), price_subtotal: Number(y.subtotal),
    discount: Number(y.descuento), display_type: false,
    // Las pantallas del cotizador solo revisan que la línea tenga producto
    product_id: [y.productoId ?? 0, x.tipo],
    ...(y.anchoM !== null && { x_studio_ancho_m: Number(y.anchoM) }),
    ...(y.altoM !== null && { x_studio_alto_m: Number(y.altoM) }),
  }))
  return { ...comoSaleOrder(x), order_line }
}

/** Edición de una línea desde Cotizaciones (precio, cantidad, texto, medidas). */
export async function actualizarLinea(lineId: number, d: {
  price_unit?: number; product_uom_qty?: number; name?: string; x_studio_ancho_m?: number; x_studio_alto_m?: number; discount?: number
}) {
  await getDb().transaction(async (tx) => {
    const [y] = await tx.select().from(l).where(eq(l.id, lineId)).limit(1)
    if (!y) throw new Error('Línea no encontrada')
    const [venta] = await tx.select({ estado: v.estado }).from(v).where(eq(v.id, y.ventaId)).for('update').limit(1)
    if (venta?.estado !== 'borrador' && venta?.estado !== 'enviada') throw new Error('Solo se pueden editar cotizaciones sin confirmar.')
    const nuevo = {
      product_uom_qty: d.product_uom_qty ?? Number(y.cantidad),
      price_unit: d.price_unit ?? Number(y.precioUnitario),
      discount: d.discount ?? Number(y.descuento),
      name: d.name ?? y.descripcion,
    }
    await tx.update(l).set({
      descripcion: nuevo.name, cantidad: String(nuevo.product_uom_qty), precioUnitario: String(nuevo.price_unit),
      descuento: String(nuevo.discount), subtotal: String(subtotalDe(nuevo)),
      ...(d.x_studio_ancho_m !== undefined && { anchoM: String(d.x_studio_ancho_m) }),
      ...(d.x_studio_alto_m !== undefined && { altoM: String(d.x_studio_alto_m) }),
    }).where(eq(l.id, lineId))
    await recalcularTotales(tx, y.ventaId)
  })
}

export async function numeroDeVenta(id: number): Promise<string | null> {
  const [x] = await getDb().select({ numero: v.numero }).from(v).where(eq(v.id, id)).limit(1)
  return x?.numero ?? null
}
