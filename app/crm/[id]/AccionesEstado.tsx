'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RotateCcw, ThumbsDown, Trophy } from 'lucide-react'
import { marcarGanada, marcarPerdida, reabrir } from '@/app/actions/crm'
import { DialogoPerdida } from '../_kanban/DialogoPerdida'

/** Botones Ganada / Perdida / Reabrir de la ficha. */
export function AccionesEstado({ id, titulo, estado, motivos }: {
  id: number
  titulo: string
  estado: 'abierta' | 'ganada' | 'perdida'
  motivos: { id: number; nombre: string }[]
}) {
  const [perdiendo, setPerdiendo] = useState(false)
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  const ejecutar = (accion: () => Promise<void>) => startTransition(async () => {
    try {
      await accion()
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.')
    }
  })

  const boton = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium border disabled:opacity-60'
  return (
    <div className="flex flex-wrap items-center gap-2">
      {estado === 'abierta' ? (
        <>
          <button type="button" disabled={pending} onClick={() => ejecutar(() => marcarGanada(id))}
            className={`${boton} border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700`}>
            <Trophy size={15} /> Ganada
          </button>
          <button type="button" disabled={pending} onClick={() => setPerdiendo(true)}
            className={`${boton} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
            <ThumbsDown size={15} /> Perdida
          </button>
        </>
      ) : (
        <>
          <span className={`px-2 py-1 rounded text-sm font-medium ${estado === 'ganada' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
            {estado === 'ganada' ? 'Ganada' : 'Perdida'}
          </span>
          <button type="button" disabled={pending} onClick={() => ejecutar(() => reabrir(id))}
            className={`${boton} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
            <RotateCcw size={15} /> Reabrir
          </button>
        </>
      )}
      {error && <span className="text-sm text-red-600">{error}</span>}
      {perdiendo && (
        <DialogoPerdida tarjeta={{ titulo }} motivos={motivos} onCerrar={() => setPerdiendo(false)}
          onConfirmar={(motivoId, comentario) => {
            setPerdiendo(false)
            ejecutar(() => marcarPerdida(id, motivoId, comentario))
          }} />
      )}
    </div>
  )
}
