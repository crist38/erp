import type { EstadoOf, EstadoOt, TipoOf } from '@/lib/db/schema'

export const TIPO_OF_LABELS: Record<TipoOf, string> = {
  termopanel: 'Termopanel', monolitico: 'Monolítico', ventana_pvc: 'Ventana PVC', ventana_aluminio: 'Ventana aluminio',
}

export const ESTADO_OF_LABELS: Record<EstadoOf, string> = {
  confirmada: 'Por empezar', en_curso: 'En curso', terminada: 'Terminada', cancelada: 'Cancelada',
}

export const ESTADO_OF_CLASES: Record<EstadoOf, string> = {
  confirmada: 'bg-sky-100 text-sky-800', en_curso: 'bg-amber-100 text-amber-800',
  terminada: 'bg-emerald-100 text-emerald-800', cancelada: 'bg-slate-100 text-slate-500',
}

export const ESTADO_OT_LABELS: Record<EstadoOt, string> = {
  espera: 'En espera', lista: 'Lista', en_curso: 'En curso', pausada: 'Pausada', terminada: 'Terminada', cancelada: 'Cancelada',
}

export const ESTADO_OT_CLASES: Record<EstadoOt, string> = {
  espera: 'bg-slate-100 text-slate-600', lista: 'bg-sky-100 text-sky-800', en_curso: 'bg-amber-100 text-amber-800',
  pausada: 'bg-orange-100 text-orange-800', terminada: 'bg-emerald-100 text-emerald-800', cancelada: 'bg-slate-100 text-slate-400',
}

/** "[V1] Termopanel 540 x 1380 mm | C1: ... | C2: ..." → título y detalle. */
export function partesDescripcion(d: string): { titulo: string; detalle: string } {
  const [titulo, ...resto] = d.split('|').map((x) => x.trim())
  return { titulo, detalle: resto.join(' · ') }
}

export const minutosATexto = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.round(m)} min`)
