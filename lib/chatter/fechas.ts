// Fechas del chatter en hora de Chile. Sin imports de servidor: se usa en componentes de cliente.

const ZONA = 'America/Santiago'

const dia = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: ZONA })

/** vencida (antes de hoy), hoy o futura, según el día en Chile. */
export function estadoVencimiento(vence: Date | string, ahora = new Date()): 'vencida' | 'hoy' | 'futura' {
  const v = dia(new Date(vence))
  const h = dia(ahora)
  return v < h ? 'vencida' : v === h ? 'hoy' : 'futura'
}

/** "Hoy", "Mañana", "Ayer", "Hace 3 días", "En 5 días" o la fecha, con la hora si no es 09:00. */
export function textoVencimiento(vence: Date | string, ahora = new Date()): string {
  const v = new Date(vence)
  const dias = Math.round((Date.parse(dia(v)) - Date.parse(dia(ahora))) / 86_400_000)
  const hora = v.toLocaleTimeString('es-CL', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const conHora = (t: string) => (hora === '09:00' ? t : `${t}, ${hora}`)
  if (dias === 0) return conHora('Hoy')
  if (dias === 1) return conHora('Mañana')
  if (dias === -1) return conHora('Ayer')
  if (dias < 0 && dias > -8) return conHora(`Hace ${-dias} días`)
  if (dias > 0 && dias < 8) return conHora(`En ${dias} días`)
  return conHora(v.toLocaleDateString('es-CL', { timeZone: ZONA, day: 'numeric', month: 'short', year: 'numeric' }))
}

export function fechaHora(d: Date | string): string {
  return new Date(d).toLocaleString('es-CL', {
    timeZone: ZONA, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
}

/** AAAA-MM-DD de hoy + n días en Chile, para el valor por defecto de un input date. */
export function fechaEnDias(n: number, ahora = new Date()): string {
  return dia(new Date(ahora.getTime() + n * 86_400_000))
}

export const CLASES_VENCIMIENTO = {
  vencida: 'text-red-600',
  hoy: 'text-amber-600',
  futura: 'text-emerald-700',
} as const
