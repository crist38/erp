'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { accionOt, cancelarOrden } from '@/app/actions/fabricacion'
import type { EstadoOt } from '@/lib/db/schema'

const boton = 'px-2.5 py-1 rounded-md text-xs border disabled:opacity-60'

export function AccionesOt({ id, estado, cantidad, trabajando }: { id: number; estado: EstadoOt; cantidad: number; trabajando: boolean }) {
  const router = useRouter()
  const [pendiente, start] = useTransition()
  const [error, setError] = useState('')
  if (estado === 'terminada' || estado === 'cancelada') return null
  const hacer = (accion: 'iniciar' | 'pausar' | 'terminar') => start(async () => {
    let cant: number | undefined
    if (accion === 'terminar') {
      const r = prompt('Cantidad terminada', String(cantidad))
      if (r === null) return
      cant = Number(r.replace(',', '.'))
      if (!(cant >= 0)) return setError('Cantidad no válida')
    }
    const res = await accionOt(id, accion, cant)
    setError(res.error ?? '')
    router.refresh()
  })
  return (
    <div className="flex flex-wrap justify-end gap-1">
      {trabajando
        ? <button disabled={pendiente} onClick={() => hacer('pausar')} className={`${boton} border-slate-200 bg-white hover:border-marca`}>Pausar</button>
        : <button disabled={pendiente} onClick={() => hacer('iniciar')} className={`${boton} border-slate-200 bg-white hover:border-marca`}>Iniciar</button>}
      <button disabled={pendiente} onClick={() => hacer('terminar')} className={`${boton} bg-marca border-marca text-white hover:bg-marca-oscuro`}>Terminar</button>
      {error && <span className="w-full text-xs text-red-600">{error}</span>}
    </div>
  )
}

export function CancelarOf({ id }: { id: number }) {
  const router = useRouter()
  const [pendiente, start] = useTransition()
  return (
    <button disabled={pendiente} className={`${boton} border-red-200 text-red-700 bg-white hover:bg-red-50`}
      onClick={() => confirm('¿Cancelar esta orden de fabricación y sus órdenes de trabajo abiertas?') && start(async () => {
        await cancelarOrden(id)
        router.refresh()
      })}>
      Cancelar orden
    </button>
  )
}
