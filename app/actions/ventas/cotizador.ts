'use server'

// Datos del cotizador que antes vivían en Firebase y ahora están en Postgres:
// abonos de las ventas propias y la configuración de precios.

import { eq } from 'drizzle-orm'
import { getDb, schema } from '@/lib/db'
import { requireRol } from '@/app/actions/auth'
import { getUsuarioCotizador } from '@/lib/cotizador/sesion'
import { modoFabricacion, ventasPropias } from '@/lib/ventas/modo'
import type { Abono } from '@/lib/cotizador/abonos'

const CLAVE_CONFIG = 'cotizador.termopaneles'

/** Dónde guarda el cotizador: 'propio' (tabla ventas del ERP) u 'odoo'. */
export async function modoVentasCotizador(): Promise<'propio' | 'odoo'> {
  return ventasPropias() ? 'propio' : 'odoo'
}

/** Dónde se crean las órdenes de fabricación de las ventas del ERP. */
export async function modoFabricacionCotizador(): Promise<'propio' | 'odoo'> {
  return ventasPropias() && modoFabricacion() === 'propio' ? 'propio' : 'odoo'
}

/** Abonos de una venta propia. null si las ventas siguen en Odoo (los abonos van a Firebase). */
export async function leerAbonosVenta(ventaId: number): Promise<Abono[] | null> {
  if (!ventasPropias()) return null
  if (!(await getUsuarioCotizador())) return []
  const filas = await getDb().select().from(schema.ventaAbonos)
    .where(eq(schema.ventaAbonos.ventaId, ventaId)).orderBy(schema.ventaAbonos.fecha, schema.ventaAbonos.id)
  return filas.map((a) => ({ id: String(a.id), fecha: a.fecha, monto: Number(a.monto), medio: a.medio }))
}

/** Reemplaza los abonos de una venta propia. null si las ventas siguen en Odoo. */
export async function guardarAbonosVenta(ventaId: number, abonos: Abono[]): Promise<{ exito: boolean; error?: string } | null> {
  if (!ventasPropias()) return null
  if (!(await getUsuarioCotizador())) return { exito: false, error: 'Sesión expirada.' }
  const validos = abonos.filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a.fecha) && Number(a.monto) > 0)
  try {
    await getDb().transaction(async (tx) => {
      const [venta] = await tx.select({ id: schema.ventas.id }).from(schema.ventas).where(eq(schema.ventas.id, ventaId)).limit(1)
      if (!venta) throw new Error('La venta no existe.')
      await tx.delete(schema.ventaAbonos).where(eq(schema.ventaAbonos.ventaId, ventaId))
      if (validos.length) {
        await tx.insert(schema.ventaAbonos).values(validos.map((a) => ({
          ventaId, fecha: a.fecha, monto: String(Math.round(Number(a.monto))), medio: String(a.medio || 'Otro').slice(0, 40),
        })))
      }
    })
    return { exito: true }
  } catch (e) {
    return { exito: false, error: e instanceof Error ? e.message : 'No se pudieron guardar los abonos.' }
  }
}

/** Configuración de precios guardada en el ERP, o null si todavía no se ha guardado aquí. */
export async function leerConfigCotizador(): Promise<unknown | null> {
  if (!(await getUsuarioCotizador())) return null
  const [fila] = await getDb().select({ valor: schema.configuracion.valor }).from(schema.configuracion)
    .where(eq(schema.configuracion.clave, CLAVE_CONFIG)).limit(1)
  return fila?.valor ?? null
}

/** Guarda la configuración de precios (solo Administración). */
export async function guardarConfigCotizador(config: unknown): Promise<void> {
  const user = await requireRol()
  if (!config || typeof config !== 'object') throw new Error('Configuración inválida.')
  await getDb().insert(schema.configuracion)
    .values({ clave: CLAVE_CONFIG, valor: config, actualizadoPor: user.uid, actualizadoEn: new Date() })
    .onConflictDoUpdate({ target: schema.configuracion.clave, set: { valor: config, actualizadoPor: user.uid, actualizadoEn: new Date() } })
}
