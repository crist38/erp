const clpFormat = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 })

/** Monto en pesos chilenos: $ 1.250.000 */
export function clp(valor: number | string | null | undefined): string {
  return clpFormat.format(Number(valor ?? 0))
}

/** Monto abreviado para encabezados de columna: $1,3 M, $850 mil */
export function clpCorto(valor: number): string {
  if (Math.abs(valor) >= 1_000_000) return `$${(valor / 1_000_000).toLocaleString('es-CL', { maximumFractionDigits: 1 })} M`
  if (Math.abs(valor) >= 1_000) return `$${Math.round(valor / 1_000).toLocaleString('es-CL')} mil`
  return clp(valor)
}
