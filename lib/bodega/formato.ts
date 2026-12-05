const fmt = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 3 })

/** Cantidad de bodega: 12, 3,5, 1.250,25 */
export function cantidad(n: number | string): string {
  return fmt.format(Number(n))
}
