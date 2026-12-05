'use server'

// Enlaza cada cotización guardada con su oportunidad del CRM.
// Antes el cotizador vivía en otro repositorio y avisaba al ERP por HTTP
// (/api/integraciones/cotizador); ahora está dentro del ERP y llama directo.

import { revalidatePath } from 'next/cache'
import { leerCotizacion, recibirCotizacion } from '@/lib/crm/cotizaciones'
import { getUsuarioCotizador } from '@/lib/cotizador/sesion'
import { ventasPropias } from '@/lib/ventas/modo'
import { avisarVentaCrm } from '@/lib/ventas/crm'

export type TipoCotizacionErp = 'termopaneles' | 'monoliticos' | 'formas'

export interface AvisoCotizacion {
  oportunidadId?: number | null
  tipo: TipoCotizacionErp
  referencia: string
  numero?: string | null
  total: number
  confirmada: boolean
  url?: string | null
}

export interface ResultadoAviso {
  /** Se mantiene por compatibilidad con el cotizador: dentro del ERP siempre es true */
  configurado: boolean
  enlazada?: boolean
  error?: string
}

export async function avisarCotizacionErp(a: AvisoCotizacion): Promise<ResultadoAviso> {
  if (!(await getUsuarioCotizador())) return { configurado: true, error: 'Sesión expirada.' }
  // Venta propia: la referencia es el id de la venta en el ERP (las de Firebase no son numéricas)
  if (ventasPropias() && /^\d+$/.test(String(a.referencia))) {
    const enlazada = await avisarVentaCrm(Number(a.referencia), a.oportunidadId)
    return { configurado: true, enlazada }
  }
  const leido = leerCotizacion(a)
  if ('error' in leido) return { configurado: true, error: leido.error }
  try {
    const r = await recibirCotizacion(leido.datos)
    if (r.enlazada) revalidatePath('/crm')
    return { configurado: true, enlazada: r.enlazada }
  } catch (err) {
    console.error('Error al enlazar la cotización con el CRM:', err)
    return { configurado: true, error: 'No se pudo guardar el enlace en el CRM.' }
  }
}

/** Nombre del usuario del ERP con sesión, para saludar en las páginas del cotizador. */
export async function nombreUsuarioCotizador(): Promise<string> {
  return (await getUsuarioCotizador())?.nombre ?? ''
}
