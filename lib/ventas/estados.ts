import type { EstadoVenta, TipoVenta } from '@/lib/db/schema'

export const ESTADO_VENTA_LABELS: Record<EstadoVenta, string> = {
  borrador: 'Cotización',
  enviada: 'Cotización enviada',
  confirmada: 'Confirmada',
  en_fabricacion: 'En fabricación',
  lista_entrega: 'Lista para entrega',
  entregada: 'Entregada',
  cancelada: 'Cancelada',
}

export const ESTADO_VENTA_CLASES: Record<EstadoVenta, string> = {
  borrador: 'bg-slate-100 text-slate-700',
  enviada: 'bg-sky-100 text-sky-800',
  confirmada: 'bg-emerald-100 text-emerald-800',
  en_fabricacion: 'bg-amber-100 text-amber-800',
  lista_entrega: 'bg-violet-100 text-violet-800',
  entregada: 'bg-emerald-200 text-emerald-900',
  cancelada: 'bg-red-100 text-red-700',
}

export const TIPO_VENTA_LABELS: Record<TipoVenta, string> = {
  termopaneles: 'Termopaneles',
  monoliticos: 'Vidrio monolítico',
  formas: 'Termopaneles con forma',
  ventanas_pvc: 'Ventanas PVC',
  ventanas_aluminio: 'Ventanas aluminio',
}

// Estados de Odoo (sale.order.state) que esperan las pantallas del cotizador
export type EstadoOdoo = 'draft' | 'sent' | 'sale' | 'cancel'

export function estadoOdoo(e: EstadoVenta): EstadoOdoo {
  if (e === 'borrador') return 'draft'
  if (e === 'enviada') return 'sent'
  if (e === 'cancelada') return 'cancel'
  return 'sale'
}

export function estadosDesdeOdoo(s: string): EstadoVenta[] | null {
  if (s === 'draft') return ['borrador']
  if (s === 'sent') return ['enviada']
  if (s === 'cancel') return ['cancelada']
  if (s === 'sale' || s === 'done') return ['confirmada', 'en_fabricacion', 'lista_entrega', 'entregada']
  return null
}

/** IVA de Chile sobre el neto, redondeado a pesos. */
export function calcularTotales(neto: number) {
  const n = Math.round(neto)
  const iva = Math.round(n * 0.19)
  return { neto: n, iva, total: n + iva }
}
