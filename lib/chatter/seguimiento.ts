// Escribe en el historial (Chatter) de cualquier registro: mensajes del sistema
// y el seguimiento de cambios de campos ("Etapa: Calificado → Cotización enviada").

import { getDb, schema } from '@/lib/db'
import type { Modelo } from '@/lib/db/schema'

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0]
type Db = ReturnType<typeof getDb> | Tx

export interface Cambio {
  campo: string
  etiqueta: string
  valorAnterior: string | null
  valorNuevo: string | null
}

/**
 * Compara dos versiones de un registro y retorna los campos que cambiaron.
 * `campos` indica qué campos seguir, con su nombre visible y cómo mostrar el valor.
 */
export function compararCampos<T extends Record<string, unknown>>(
  antes: T,
  despues: Partial<T>,
  campos: { campo: keyof T & string; etiqueta: string; mostrar?: (v: unknown) => string | null }[],
): Cambio[] {
  const cambios: Cambio[] = []
  for (const { campo, etiqueta, mostrar } of campos) {
    if (!(campo in despues)) continue
    const a = antes[campo]
    const d = despues[campo]
    const igual = a instanceof Date || d instanceof Date
      ? (a as Date | null)?.getTime() === (d as Date | null)?.getTime()
      : String(a ?? '') === String(d ?? '')
    if (igual) continue
    const ver = mostrar ?? ((v: unknown) => (v === null || v === undefined || v === '' ? null : String(v)))
    cambios.push({ campo, etiqueta, valorAnterior: ver(a), valorNuevo: ver(d) })
  }
  return cambios
}

/** Agrega un mensaje al historial del registro, con sus cambios de campos si los hay. */
export async function registrarMensaje(db: Db, m: {
  modelo: Modelo
  registroId: number
  tipo: 'nota' | 'cambio' | 'actividad' | 'sistema'
  cuerpo?: string | null
  autorId?: number | null
  cambios?: Cambio[]
}): Promise<void> {
  if (m.tipo === 'cambio' && !m.cambios?.length) return
  const [mensaje] = await db.insert(schema.mensajes).values({
    modelo: m.modelo,
    registroId: m.registroId,
    tipo: m.tipo,
    cuerpo: m.cuerpo ?? null,
    autorId: m.autorId ?? null,
  }).returning({ id: schema.mensajes.id })
  if (m.cambios?.length) {
    await db.insert(schema.mensajeCambios).values(m.cambios.map((c) => ({ ...c, mensajeId: mensaje.id })))
  }
}
