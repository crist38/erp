// Cotizaciones que llegan desde el cotizador Termopanel y se enlazan a oportunidades del CRM.

import { and, asc, eq } from 'drizzle-orm'
import { getDb, schema } from '@/lib/db'
import type { CrmOportunidad } from '@/lib/db/schema'
import { registrarMensaje, type Cambio } from '@/lib/chatter/seguimiento'
import { cambiosLegibles, ganarOportunidad } from '@/lib/crm/historial'
import { clp } from '@/lib/formato'

const o = schema.crmOportunidades
const c = schema.crmCotizaciones

export const TIPOS_COTIZACION = ['termopaneles', 'monoliticos', 'formas'] as const
export type TipoCotizacion = (typeof TIPOS_COTIZACION)[number]

export const TIPO_COTIZACION_LABELS: Record<TipoCotizacion | 'ventanas_pvc' | 'ventanas_aluminio', string> = {
  termopaneles: 'Termopaneles',
  monoliticos: 'Vidrio monolítico',
  formas: 'Termopaneles con forma',
  ventanas_pvc: 'Ventanas PVC',
  ventanas_aluminio: 'Ventanas aluminio',
}

// Etapa a la que pasa una oportunidad abierta al recibir su primera cotización
export const ETAPA_COTIZADA = 'Cotización enviada'

export interface CotizacionRecibida {
  oportunidadId?: number | null
  /** termopanel: cotizador con Odoo o Firebase (referencia = id allá); erp: venta propia (referencia = ventas.id) */
  sistema?: 'termopanel' | 'erp'
  tipo: TipoCotizacion | 'ventanas_pvc' | 'ventanas_aluminio'
  referencia: string
  numero?: string | null
  total: number
  confirmada?: boolean
  url?: string | null
}

/** Valida el JSON recibido. Retorna el error en texto o los datos limpios. */
export function leerCotizacion(body: unknown): { error: string } | { datos: CotizacionRecibida } {
  if (!body || typeof body !== 'object') return { error: 'Se esperaba un objeto JSON.' }
  const b = body as Record<string, unknown>
  const tipo = String(b.tipo ?? '')
  if (!(TIPOS_COTIZACION as readonly string[]).includes(tipo)) return { error: `tipo debe ser ${TIPOS_COTIZACION.join(', ')}.` }
  const referencia = typeof b.referencia === 'string' || typeof b.referencia === 'number' ? String(b.referencia).trim() : ''
  if (!referencia || referencia.length > 200) return { error: 'Falta referencia.' }
  const total = Number(b.total)
  if (!Number.isFinite(total) || total < 0) return { error: 'total debe ser un número mayor o igual a 0.' }
  const oportunidadId = b.oportunidadId === undefined || b.oportunidadId === null || b.oportunidadId === '' ? null : Number(b.oportunidadId)
  if (oportunidadId !== null && !Number.isInteger(oportunidadId)) return { error: 'oportunidadId no es válido.' }
  const texto = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
  const url = texto(b.url, 500)
  return {
    datos: {
      oportunidadId, tipo: tipo as TipoCotizacion, referencia, total,
      numero: texto(b.numero, 50),
      confirmada: b.confirmada === true,
      url: url && /^https?:\/\//.test(url) ? url : null,
    },
  }
}

export type ResultadoCotizacion =
  | { enlazada: false; motivo: string }
  | { enlazada: true; oportunidadId: number; cotizacionId: number; nueva: boolean }

/**
 * Crea o actualiza la cotización enlazada y aplica sus efectos en la oportunidad:
 * - Primera cotización: si el ingreso esperado está en 0 toma el total, y si la
 *   oportunidad está antes de "Cotización enviada" pasa a esa etapa.
 * - Si cambia el total de la única cotización y el ingreso esperado era ese total, se actualiza.
 * - Cotización confirmada (pasó a venta): la oportunidad queda ganada.
 * Todo queda en el historial de la oportunidad.
 */
export async function recibirCotizacion(d: CotizacionRecibida): Promise<ResultadoCotizacion> {
  const db = getDb()
  const sistema = d.sistema ?? 'termopanel'
  const [existente] = await db.select().from(c)
    .where(and(eq(c.sistema, sistema), eq(c.tipo, d.tipo), eq(c.referencia, d.referencia))).limit(1)

  const oportunidadId = existente?.oportunidadId ?? d.oportunidadId
  if (!oportunidadId) return { enlazada: false, motivo: 'La cotización no está enlazada a una oportunidad.' }
  const [op] = await db.select().from(o).where(eq(o.id, oportunidadId)).limit(1)
  if (!op) return { enlazada: false, motivo: `La oportunidad ${oportunidadId} no existe.` }

  const numero = d.numero ?? existente?.numero ?? d.referencia
  const etiqueta = `${TIPO_COTIZACION_LABELS[d.tipo].toLowerCase()} ${numero}`
  const ahora = new Date()

  const cotizacionId = await db.transaction(async (tx) => {
    let id: number
    if (existente) {
      const cambios: Cambio[] = []
      if (Number(existente.total) !== d.total) {
        cambios.push({ campo: 'total', etiqueta: 'Total cotización', valorAnterior: clp(existente.total), valorNuevo: clp(d.total) })
      }
      if (existente.confirmada !== !!d.confirmada) {
        cambios.push({ campo: 'confirmada', etiqueta: 'Cotización', valorAnterior: existente.confirmada ? 'Confirmada' : 'Borrador', valorNuevo: d.confirmada ? 'Confirmada' : 'Borrador' })
      }
      await tx.update(c).set({
        numero, total: String(d.total), confirmada: !!d.confirmada, url: d.url ?? existente.url, actualizadoEn: ahora,
      }).where(eq(c.id, existente.id))
      await registrarMensaje(tx, {
        modelo: 'oportunidad', registroId: oportunidadId, tipo: 'cambio',
        cuerpo: `Cotización de ${etiqueta} actualizada en el cotizador`, cambios,
      })
      id = existente.id
    } else {
      const [fila] = await tx.insert(c).values({
        oportunidadId, sistema, tipo: d.tipo, referencia: d.referencia, numero,
        total: String(d.total), confirmada: !!d.confirmada, url: d.url,
      }).returning({ id: c.id })
      await registrarMensaje(tx, {
        modelo: 'oportunidad', registroId: oportunidadId, tipo: 'sistema',
        cuerpo: `Cotización de ${etiqueta} creada en el cotizador por ${clp(d.total)}`,
      })
      id = fila.id
    }

    // Efectos sobre la oportunidad, solo si sigue abierta
    if (op.estado === 'abierta') {
      const cambiosOp: Partial<CrmOportunidad> = {}
      const ingreso = Number(op.ingresoEsperado)
      if (!existente && ingreso === 0) cambiosOp.ingresoEsperado = String(d.total)
      if (existente && ingreso === Number(existente.total) && ingreso !== d.total) {
        const enlazadas = await tx.select({ id: c.id }).from(c).where(eq(c.oportunidadId, oportunidadId))
        if (enlazadas.length === 1) cambiosOp.ingresoEsperado = String(d.total)
      }
      if (!existente) {
        const [actual] = await tx.select().from(schema.crmEtapas).where(eq(schema.crmEtapas.id, op.etapaId)).limit(1)
        const [cotizada] = await tx.select().from(schema.crmEtapas)
          .where(and(eq(schema.crmEtapas.nombre, ETAPA_COTIZADA), eq(schema.crmEtapas.activa, true))).limit(1)
        if (cotizada && actual && actual.secuencia < cotizada.secuencia) {
          const [primera] = await tx.select({ orden: o.orden }).from(o)
            .where(eq(o.etapaId, cotizada.id)).orderBy(asc(o.orden)).limit(1)
          Object.assign(cambiosOp, { etapaId: cotizada.id, orden: (primera?.orden ?? 1) - 1, probabilidad: cotizada.probabilidad })
        }
      }
      if (Object.keys(cambiosOp).length) {
        cambiosOp.actualizadoEn = ahora
        await tx.update(o).set(cambiosOp).where(eq(o.id, oportunidadId))
        await registrarMensaje(tx, {
          modelo: 'oportunidad', registroId: oportunidadId, tipo: 'cambio',
          cambios: await cambiosLegibles(op, cambiosOp),
        })
      }
    }
    return id
  })

  if (d.confirmada && !existente?.confirmada && op.estado === 'abierta') {
    await ganarOportunidad(oportunidadId, null, `Cotización ${numero} confirmada en el cotizador`)
  }
  return { enlazada: true, oportunidadId, cotizacionId, nueva: !existente }
}
