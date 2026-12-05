'use server'

import { revalidatePath } from 'next/cache'
import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { getDb, schema } from '@/lib/db'
import { requireRol } from '@/app/actions/auth'
import { ajustarAConteo, ErrorStock, registrarMovimiento } from '@/lib/bodega/stock'
import type { TipoMovimiento } from '@/lib/db/schema'

// Ver existencias y movimientos: Bodega, Taller y Vendedor (y Administración).
// Registrar movimientos y conteos: solo Bodega y Administración.
const VEN = ['bodega', 'taller', 'vendedor'] as const

export async function listarBodegas() {
  await requireRol(...VEN)
  return getDb().select().from(schema.bodegas).where(eq(schema.bodegas.activa, true)).orderBy(asc(schema.bodegas.secuencia))
}

export interface FilaExistencia {
  id: number
  codigo: string | null
  nombre: string
  unidad: string
  categoria: string | null
  stockMinimo: number
  porBodega: Record<number, number>
  /** Suma de las bodegas que no son de mermas */
  disponible: number
  bajoMinimo: boolean
}

/**
 * Productos que controlan stock (o que tienen saldo), con su saldo por bodega.
 * `bajo` deja solo los que están en o bajo su mínimo.
 */
export async function listarExistencias(q = '', bajo = false): Promise<FilaExistencia[]> {
  await requireRol(...VEN)
  const db = getDb()
  const { productos, categoriasProducto, existencias, bodegas } = schema
  const filtros: SQL[] = [eq(productos.activo, true)]
  const texto = q.trim()
  if (texto) filtros.push(or(ilike(productos.nombre, `%${texto}%`), ilike(productos.codigo, `%${texto}%`))!)
  filtros.push(or(
    eq(productos.controlaStock, true),
    sql`exists (select 1 from ${existencias} e where e.producto_id = ${productos.id} and e.cantidad <> 0)`,
  )!)

  const prods = await db.select({ p: productos, categoria: categoriasProducto.nombre }).from(productos)
    .leftJoin(categoriasProducto, eq(productos.categoriaId, categoriasProducto.id))
    .where(and(...filtros)).orderBy(asc(categoriasProducto.nombre), asc(productos.nombre)).limit(1000)
  if (!prods.length) return []

  const saldos = await db.select({ productoId: existencias.productoId, bodegaId: existencias.bodegaId, cantidad: existencias.cantidad, esMerma: bodegas.esMerma })
    .from(existencias).innerJoin(bodegas, eq(existencias.bodegaId, bodegas.id))
    .where(inArray(existencias.productoId, prods.map((x) => x.p.id)))

  const filas = prods.map(({ p, categoria }) => {
    const porBodega: Record<number, number> = {}
    let disponible = 0
    for (const s of saldos) {
      if (s.productoId !== p.id) continue
      porBodega[s.bodegaId] = Number(s.cantidad)
      if (!s.esMerma) disponible += Number(s.cantidad)
    }
    const stockMinimo = Number(p.stockMinimo)
    return {
      id: p.id, codigo: p.codigo, nombre: p.nombre, unidad: p.unidad, categoria, stockMinimo, porBodega,
      disponible: Math.round(disponible * 1000) / 1000,
      bajoMinimo: p.controlaStock && stockMinimo > 0 && disponible <= stockMinimo,
    }
  })
  return bajo ? filas.filter((f) => f.bajoMinimo) : filas
}

/** Cantidad de productos en o bajo su stock mínimo (para el aviso de Inicio y Bodega). */
export async function contarBajoMinimo(): Promise<number> {
  const { productos, existencias, bodegas } = schema
  const [r] = await getDb().select({ n: sql<number>`count(*)::int` }).from(productos)
    .where(and(
      eq(productos.activo, true), eq(productos.controlaStock, true), sql`${productos.stockMinimo} > 0`,
      sql`coalesce((select sum(e.cantidad) from ${existencias} e join ${bodegas} b on b.id = e.bodega_id
        where e.producto_id = ${productos.id} and not b.es_merma), 0) <= ${productos.stockMinimo}`,
    ))
  return r?.n ?? 0
}

export async function listarMovimientos(f: { productoId?: number; bodegaId?: number; tipo?: TipoMovimiento }) {
  await requireRol(...VEN)
  const m = schema.movimientosStock
  const desde = alias(schema.bodegas, 'desde')
  const hacia = alias(schema.bodegas, 'hacia')
  const filtros: SQL[] = []
  if (f.productoId) filtros.push(eq(m.productoId, f.productoId))
  if (f.bodegaId) filtros.push(or(eq(m.desdeBodegaId, f.bodegaId), eq(m.haciaBodegaId, f.bodegaId))!)
  if (f.tipo) filtros.push(eq(m.tipo, f.tipo))
  return getDb().select({
    id: m.id, fecha: m.fecha, tipo: m.tipo, cantidad: m.cantidad, documento: m.documento, notas: m.notas,
    productoId: m.productoId, producto: schema.productos.nombre, codigo: schema.productos.codigo, unidad: schema.productos.unidad,
    desde: desde.nombre, hacia: hacia.nombre, usuario: schema.usuarios.nombre,
  }).from(m)
    .innerJoin(schema.productos, eq(m.productoId, schema.productos.id))
    .leftJoin(desde, eq(m.desdeBodegaId, desde.id))
    .leftJoin(hacia, eq(m.haciaBodegaId, hacia.id))
    .leftJoin(schema.usuarios, eq(m.usuarioId, schema.usuarios.id))
    .where(filtros.length ? and(...filtros) : undefined)
    .orderBy(desc(m.fecha), desc(m.id)).limit(300)
}

/** Productos que se pueden mover en bodega (los que controlan stock), para los formularios. */
export async function productosConStock() {
  await requireRol(...VEN)
  return getDb().select({
    id: schema.productos.id, codigo: schema.productos.codigo, nombre: schema.productos.nombre, unidad: schema.productos.unidad,
  }).from(schema.productos)
    .where(and(eq(schema.productos.activo, true), eq(schema.productos.controlaStock, true)))
    .orderBy(asc(schema.productos.nombre))
}

export type TipoManual = 'entrada' | 'salida' | 'traspaso' | 'merma'

export interface LineaMovimiento {
  productoId: number
  cantidad: number
  costoUnitario?: number | null
}

export interface ResultadoBodega {
  ok?: boolean
  error?: string
  registrados?: number
}

/**
 * Entrada (de proveedor a una bodega), salida (de una bodega hacia fuera), traspaso
 * (entre bodegas) o merma (de una bodega a Mermas). Todas las líneas o ninguna.
 */
export async function guardarMovimientos(d: {
  tipo: TipoManual
  desdeBodegaId?: number | null
  haciaBodegaId?: number | null
  documento?: string
  notas?: string
  lineas: LineaMovimiento[]
}): Promise<ResultadoBodega> {
  const user = await requireRol('bodega')
  const lineas = d.lineas.filter((l) => l.productoId && Number(l.cantidad) > 0)
  if (!lineas.length) return { error: 'Agregue al menos un producto con cantidad.' }

  const db = getDb()
  let desde = d.desdeBodegaId ?? null
  let hacia = d.haciaBodegaId ?? null
  if (d.tipo === 'entrada') desde = null
  if (d.tipo === 'salida') hacia = null
  if (d.tipo === 'merma') {
    const [merma] = await db.select({ id: schema.bodegas.id }).from(schema.bodegas).where(eq(schema.bodegas.esMerma, true)).limit(1)
    if (!merma) return { error: 'No hay una bodega de mermas.' }
    hacia = merma.id
  }
  if ((d.tipo === 'entrada' || d.tipo === 'traspaso') && !hacia) return { error: 'Elija la bodega de destino.' }
  if (d.tipo !== 'entrada' && !desde) return { error: 'Elija la bodega de origen.' }

  try {
    await db.transaction(async (tx) => {
      for (const l of lineas) {
        await registrarMovimiento(tx, {
          tipo: d.tipo, productoId: l.productoId, cantidad: Number(l.cantidad),
          desdeBodegaId: desde, haciaBodegaId: hacia,
          documento: d.documento, notas: d.notas, usuarioId: user.uid,
          costoUnitario: d.tipo === 'entrada' && l.costoUnitario ? Number(l.costoUnitario) : null,
        })
      }
    })
  } catch (err) {
    if (err instanceof ErrorStock) return { error: err.message }
    console.error('Error al guardar movimientos de bodega:', err)
    return { error: 'No se pudo guardar. Intente nuevamente.' }
  }
  revalidatePath('/bodega')
  return { ok: true, registrados: lineas.length }
}

/** Existencias actuales de una bodega, para el conteo físico. */
export async function existenciasDeBodega(bodegaId: number) {
  await requireRol('bodega')
  const { productos, existencias, categoriasProducto } = schema
  return getDb().select({
    id: productos.id, codigo: productos.codigo, nombre: productos.nombre, unidad: productos.unidad,
    categoria: categoriasProducto.nombre,
    cantidad: sql<string>`coalesce(${existencias.cantidad}, 0)`,
  }).from(productos)
    .leftJoin(categoriasProducto, eq(productos.categoriaId, categoriasProducto.id))
    .leftJoin(existencias, and(eq(existencias.productoId, productos.id), eq(existencias.bodegaId, bodegaId)))
    .where(and(eq(productos.activo, true), or(eq(productos.controlaStock, true), sql`${existencias.cantidad} <> 0`)))
    .orderBy(asc(categoriasProducto.nombre), asc(productos.nombre))
}

/**
 * Conteo físico de una bodega: por cada producto contado deja el saldo igual a lo contado
 * (stock inicial la primera vez, ajuste después). Los productos sin cantidad no se tocan.
 */
export async function guardarConteo(d: {
  bodegaId: number
  documento?: string
  lineas: { productoId: number; contado: number }[]
}): Promise<ResultadoBodega> {
  const user = await requireRol('bodega')
  if (!d.bodegaId) return { error: 'Elija la bodega contada.' }
  const lineas = d.lineas.filter((l) => l.productoId && Number.isFinite(l.contado) && l.contado >= 0)
  if (!lineas.length) return { error: 'No hay cantidades contadas.' }
  const documento = d.documento?.trim() || `Conteo ${new Date().toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })}`

  let registrados = 0
  try {
    await getDb().transaction(async (tx) => {
      for (const l of lineas) {
        const mov = await ajustarAConteo(tx, {
          productoId: l.productoId, bodegaId: d.bodegaId, contado: l.contado, documento, usuarioId: user.uid,
        })
        if (mov) registrados++
      }
    })
  } catch (err) {
    if (err instanceof ErrorStock) return { error: err.message }
    console.error('Error al guardar el conteo:', err)
    return { error: 'No se pudo guardar el conteo. Intente nuevamente.' }
  }
  revalidatePath('/bodega')
  return { ok: true, registrados }
}
