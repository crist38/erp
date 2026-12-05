// Cambios de oportunidades que se usan desde las acciones del CRM y desde las integraciones.

import { and, asc, eq } from 'drizzle-orm'
import { getDb, schema } from '@/lib/db'
import type { CrmOportunidad } from '@/lib/db/schema'
import { compararCampos, registrarMensaje } from '@/lib/chatter/seguimiento'
import { clp } from '@/lib/formato'

const o = schema.crmOportunidades


const ESTADOS: Record<string, string> = { abierta: 'Abierta', ganada: 'Ganada', perdida: 'Perdida' }

/** Traduce los cambios a textos legibles: nombres de etapa, vendedor y montos en CLP. */
export async function cambiosLegibles(antes: CrmOportunidad, despues: Partial<CrmOportunidad>) {
  const db = getDb()
  const nombreEtapa = async (v: unknown) => {
    if (!v) return null
    const [e] = await db.select({ n: schema.crmEtapas.nombre }).from(schema.crmEtapas).where(eq(schema.crmEtapas.id, Number(v)))
    return e?.n ?? null
  }
  const nombreUsuario = async (v: unknown) => {
    if (!v) return null
    const [u] = await db.select({ n: schema.usuarios.nombre }).from(schema.usuarios).where(eq(schema.usuarios.id, Number(v)))
    return u?.n ?? null
  }
  const nombreMotivo = async (v: unknown) => {
    if (!v) return null
    const [m] = await db.select({ n: schema.crmMotivosPerdida.nombre }).from(schema.crmMotivosPerdida)
      .where(eq(schema.crmMotivosPerdida.id, Number(v)))
    return m?.n ?? null
  }

  const cambios = compararCampos(antes, despues, [
    { campo: 'titulo', etiqueta: 'Título' },
    { campo: 'etapaId', etiqueta: 'Etapa' },
    { campo: 'estado', etiqueta: 'Estado', mostrar: (v) => ESTADOS[String(v)] ?? null },
    { campo: 'vendedorId', etiqueta: 'Vendedor' },
    { campo: 'ingresoEsperado', etiqueta: 'Ingreso esperado', mostrar: (v) => clp(v as string) },
    { campo: 'probabilidad', etiqueta: 'Probabilidad', mostrar: (v) => `${v} %` },
    { campo: 'motivoPerdidaId', etiqueta: 'Motivo de pérdida' },
    {
      campo: 'fechaCierre', etiqueta: 'Cierre estimado',
      mostrar: (v) => (v ? (v as Date).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' }) : null),
    },
  ])

  // Los ids se muestran por su nombre
  for (const c of cambios) {
    const traducir = c.campo === 'etapaId' ? nombreEtapa
      : c.campo === 'vendedorId' ? nombreUsuario
      : c.campo === 'motivoPerdidaId' ? nombreMotivo : null
    if (!traducir) continue
    c.valorAnterior = await traducir(antes[c.campo as keyof CrmOportunidad])
    c.valorNuevo = await traducir(despues[c.campo as keyof CrmOportunidad])
  }
  return cambios
}

/**
 * Marca la oportunidad como ganada y la mueve a la primera etapa de ganadas (si existe),
 * registrando el cambio en el historial. `autorId` null = lo hizo el sistema.
 */
export async function ganarOportunidad(id: number, autorId: number | null, nota?: string) {
  const db = getDb()
  const [actual] = await db.select().from(o).where(eq(o.id, id)).limit(1)
  if (!actual) throw new Error('La oportunidad ya no existe.')
  const [ganada] = await db.select().from(schema.crmEtapas)
    .where(and(eq(schema.crmEtapas.esGanada, true), eq(schema.crmEtapas.activa, true)))
    .orderBy(asc(schema.crmEtapas.secuencia)).limit(1)

  const cambios: Partial<CrmOportunidad> = {
    estado: 'ganada', probabilidad: 100, cerradaEn: new Date(), actualizadoEn: new Date(),
  }
  if (ganada && ganada.id !== actual.etapaId) {
    const [primera] = await db.select({ orden: o.orden }).from(o)
      .where(eq(o.etapaId, ganada.id)).orderBy(asc(o.orden)).limit(1)
    Object.assign(cambios, { etapaId: ganada.id, orden: (primera?.orden ?? 1) - 1 })
  }
  await db.transaction(async (tx) => {
    await tx.update(o).set(cambios).where(eq(o.id, id))
    await registrarMensaje(tx, {
      modelo: 'oportunidad', registroId: id, tipo: 'cambio', autorId, cuerpo: nota ?? null,
      cambios: await cambiosLegibles(actual, cambios),
    })
  })
}
