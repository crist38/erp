// Posición de las tarjetas dentro de una columna del Kanban.
// Cada oportunidad guarda un número decimal "orden". Al soltar una tarjeta entre
// dos, su orden queda en el promedio de ambas: se actualiza solo esa fila.

/** Diferencia mínima entre vecinos antes de tener que renumerar la columna. */
const SEPARACION_MINIMA = 1e-6

/**
 * Orden para una tarjeta que queda entre `anterior` y `siguiente` (null = borde de la columna).
 * Retorna null si ya no cabe un número entre ambos y hay que renumerar la columna.
 */
export function ordenEntre(anterior: number | null, siguiente: number | null): number | null {
  if (anterior === null && siguiente === null) return 0
  if (anterior === null) return siguiente! - 1
  if (siguiente === null) return anterior + 1
  if (siguiente - anterior < SEPARACION_MINIMA) return null
  return (anterior + siguiente) / 2
}
