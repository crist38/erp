// Movimientos de bodega. Es el único lugar que cambia la tabla existencias:
// guarda el movimiento y actualiza el saldo de las bodegas involucradas en la
// misma transacción. Lo usan las pantallas de Bodega y, más adelante,
// Fabricación (consumo, producción) y Ventas (entrega).

import { and, eq, sql } from 'drizzle-orm'
import { getDb, schema } from '@/lib/db'
import type { TipoMovimiento } from '@/lib/db/schema'

type Db = ReturnType<typeof getDb>
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export const TIPO_MOVIMIENTO_LABELS: Record<TipoMovimiento, string> = {
  stock_inicial: 'Stock inicial',
  entrada: 'Entrada',
  salida: 'Salida',
  traspaso: 'Traspaso',
  ajuste: 'Ajuste de conteo',
  consumo: 'Consumo en fabricación',
  produccion: 'Producción',
  entrega: 'Entrega a cliente',
  merma: 'Merma',
}

export interface NuevoMovimiento {
  tipo: TipoMovimiento
  productoId: number
  cantidad: number
  desdeBodegaId?: number | null
  haciaBodegaId?: number | null
  documento?: string | null
  notas?: string | null
  costoUnitario?: number | null
  usuarioId?: number | null
  fecha?: Date
}

export class ErrorStock extends Error {}

/** Redondea a 3 decimales, como la columna numeric(14,3). */
export function redondear(n: number): number {
  return Math.round(n * 1000) / 1000
}

async function sumar(tx: Tx, productoId: number, bodegaId: number, delta: number) {
  await tx.insert(schema.existencias)
    .values({ productoId, bodegaId, cantidad: String(delta) })
    .onConflictDoUpdate({
      target: [schema.existencias.productoId, schema.existencias.bodegaId],
      set: { cantidad: sql`${schema.existencias.cantidad} + ${String(delta)}`, actualizadoEn: new Date() },
    })
}

/** Saldo de un producto en una bodega, bloqueando la fila hasta el fin de la transacción. */
export async function saldoParaActualizar(tx: Tx, productoId: number, bodegaId: number): Promise<number> {
  const [fila] = await tx.select({ cantidad: schema.existencias.cantidad }).from(schema.existencias)
    .where(and(eq(schema.existencias.productoId, productoId), eq(schema.existencias.bodegaId, bodegaId)))
    .for('update')
  return Number(fila?.cantidad ?? 0)
}

/**
 * Guarda un movimiento y actualiza las existencias. Debe correr dentro de una transacción.
 * Rechaza (ErrorStock) dejar una bodega en negativo, salvo en un ajuste de conteo.
 */
export async function registrarMovimiento(tx: Tx, m: NuevoMovimiento) {
  const cantidad = redondear(m.cantidad)
  if (!(cantidad > 0)) throw new ErrorStock('La cantidad debe ser mayor que 0.')
  const desde = m.desdeBodegaId ?? null
  const hacia = m.haciaBodegaId ?? null
  if (!desde && !hacia) throw new ErrorStock('Indique la bodega de origen o de destino.')
  if (desde && desde === hacia) throw new ErrorStock('La bodega de origen y destino no pueden ser la misma.')

  if (desde && m.tipo !== 'ajuste') {
    const saldo = await saldoParaActualizar(tx, m.productoId, desde)
    if (saldo < cantidad) {
      const [p] = await tx.select({ nombre: schema.productos.nombre, unidad: schema.productos.unidad })
        .from(schema.productos).where(eq(schema.productos.id, m.productoId))
      throw new ErrorStock(`No hay suficiente ${p?.nombre ?? 'producto'}: quedan ${saldo} ${p?.unidad ?? ''} y se piden ${cantidad}.`)
    }
  }

  const [mov] = await tx.insert(schema.movimientosStock).values({
    tipo: m.tipo,
    productoId: m.productoId,
    cantidad: String(cantidad),
    desdeBodegaId: desde,
    haciaBodegaId: hacia,
    documento: m.documento?.trim() || null,
    notas: m.notas?.trim() || null,
    costoUnitario: m.costoUnitario != null ? String(m.costoUnitario) : null,
    usuarioId: m.usuarioId ?? null,
    fecha: m.fecha ?? new Date(),
  }).returning()

  if (desde) await sumar(tx, m.productoId, desde, -cantidad)
  if (hacia) await sumar(tx, m.productoId, hacia, cantidad)
  return mov
}

/**
 * Deja el saldo de un producto en una bodega igual a lo contado, con un movimiento
 * por la diferencia: "stock_inicial" si el producto nunca tuvo movimientos en esa
 * bodega, si no "ajuste". Retorna null si no hay diferencia.
 */
export async function ajustarAConteo(tx: Tx, d: {
  productoId: number; bodegaId: number; contado: number; documento?: string | null; notas?: string | null; usuarioId?: number | null
}) {
  const contado = redondear(d.contado)
  if (contado < 0) throw new ErrorStock('Lo contado no puede ser negativo.')
  const saldo = await saldoParaActualizar(tx, d.productoId, d.bodegaId)
  const diferencia = redondear(contado - saldo)
  if (diferencia === 0) return null

  const [previo] = await tx.select({ id: schema.movimientosStock.id }).from(schema.movimientosStock)
    .where(and(
      eq(schema.movimientosStock.productoId, d.productoId),
      sql`(${schema.movimientosStock.desdeBodegaId} = ${d.bodegaId} or ${schema.movimientosStock.haciaBodegaId} = ${d.bodegaId})`,
    )).limit(1)

  return registrarMovimiento(tx, {
    tipo: previo ? 'ajuste' : 'stock_inicial',
    productoId: d.productoId,
    cantidad: Math.abs(diferencia),
    desdeBodegaId: diferencia < 0 ? d.bodegaId : null,
    haciaBodegaId: diferencia > 0 ? d.bodegaId : null,
    documento: d.documento,
    notas: d.notas,
    usuarioId: d.usuarioId,
  })
}
