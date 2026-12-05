// Interruptor de la migración desde Odoo (Paso 3). Cada módulo escribe en Odoo o en la base propia.
//   MODO_VENTAS=propio      el Cotizador guarda cotizaciones y ventas en la tabla ventas
//   MODO_FABRICACION=odoo   las órdenes de fabricación se siguen creando en Odoo (hasta la etapa 3)
// Sin variable, todo sigue en Odoo como antes.

export type Modo = 'odoo' | 'propio'

export function modoVentas(): Modo {
  return process.env.MODO_VENTAS === 'propio' ? 'propio' : 'odoo'
}

export function modoFabricacion(): Modo {
  return process.env.MODO_FABRICACION === 'propio' ? 'propio' : 'odoo'
}

export const ventasPropias = () => modoVentas() === 'propio'
