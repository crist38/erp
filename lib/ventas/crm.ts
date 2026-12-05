// Enlace de las ventas propias con su oportunidad del CRM (crm_cotizaciones con sistema 'erp').

import { eq } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { getDb, schema } from '@/lib/db'
import { recibirCotizacion } from '@/lib/crm/cotizaciones'

/** Crea o actualiza la cotización enlazada en la oportunidad de la venta, si tiene una. Nunca falla. */
export async function avisarVentaCrm(ventaId: number, oportunidadId?: number | null): Promise<boolean> {
  try {
    const db = getDb()
    if (oportunidadId) {
      // Solo se enlaza si la venta aún no tiene oportunidad
      const [actual] = await db.select({ op: schema.ventas.oportunidadId }).from(schema.ventas).where(eq(schema.ventas.id, ventaId)).limit(1)
      if (actual && !actual.op) {
        await db.update(schema.ventas).set({ oportunidadId }).where(eq(schema.ventas.id, ventaId))
      }
    }
    const [v] = await db.select().from(schema.ventas).where(eq(schema.ventas.id, ventaId)).limit(1)
    if (!v?.oportunidadId) return false
    const r = await recibirCotizacion({
      sistema: 'erp', oportunidadId: v.oportunidadId, tipo: v.tipo, referencia: String(v.id), numero: v.numero,
      total: Number(v.neto), confirmada: !['borrador', 'enviada', 'cancelada'].includes(v.estado), url: `/ventas/${v.id}`,
    })
    if (r.enlazada) revalidatePath(`/crm/${v.oportunidadId}`)
    return r.enlazada
  } catch (err) {
    console.error('Error al enlazar la venta con el CRM:', err)
    return false
  }
}
