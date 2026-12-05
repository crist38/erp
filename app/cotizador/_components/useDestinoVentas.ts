'use client'

import { useEffect, useState } from 'react'
import { modoFabricacionCotizador, modoVentasCotizador } from '@/app/actions/ventas/cotizador'

/** Nombre del lugar donde se guardan las cotizaciones, para los mensajes: "el ERP" u "Odoo". */
export function useDestinoVentas(): string {
  const [destino, setDestino] = useState('Odoo')
  useEffect(() => {
    modoVentasCotizador().then((m) => setDestino(m === 'propio' ? 'el ERP' : 'Odoo')).catch(() => {})
  }, [])
  return destino
}

/** Dónde se crean las órdenes de fabricación, para los mensajes: "el ERP" u "Odoo". */
export function useDestinoFabricacion(): string {
  const [destino, setDestino] = useState('Odoo')
  useEffect(() => {
    modoFabricacionCotizador().then((m) => setDestino(m === 'propio' ? 'el ERP' : 'Odoo')).catch(() => {})
  }, [])
  return destino
}
