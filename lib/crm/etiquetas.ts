// Textos visibles de las listas fijas del CRM. Sin imports de la base: se usa en componentes de cliente.
import type { Origen, TipoTrabajo } from '@/lib/db/schema/crm'

export const TIPO_TRABAJO_LABELS: Record<TipoTrabajo, string> = {
  termopanel: 'Termopanel',
  ventana_pvc: 'Ventana PVC',
  ventana_aluminio: 'Ventana aluminio',
  reparacion: 'Reparación',
  recambio: 'Recambio',
  otro: 'Otro',
}

export const ORIGEN_LABELS: Record<Origen, string> = {
  web: 'Sitio web',
  telefono: 'Teléfono',
  whatsapp: 'WhatsApp',
  referido: 'Referido',
  visita_local: 'Visita al local',
  cotizador: 'Cotizador',
  otro: 'Otro',
}

// Paleta fija para etiquetas (crm_etiquetas.color es el índice)
export const COLORES_ETIQUETA = [
  'bg-slate-100 text-slate-700',
  'bg-sky-100 text-sky-800',
  'bg-emerald-100 text-emerald-800',
  'bg-amber-100 text-amber-800',
  'bg-rose-100 text-rose-800',
  'bg-violet-100 text-violet-800',
]
