'use client'

import { useState } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { ChevronsLeftRight, ChevronsRightLeft, Plus } from 'lucide-react'
import type { EtapaTablero, Tarjeta } from '@/app/actions/crm'
import { clpCorto } from '@/lib/formato'
import { TarjetaOrdenable, type AccionesTarjeta } from './Tarjeta'
import { CreacionRapida } from './CreacionRapida'

/** Una etapa del pipeline: encabezado con total y cantidad, alta rápida y sus tarjetas. */
export function Columna({ etapa, tarjetas, acciones }: {
  etapa: EtapaTablero
  tarjetas: Tarjeta[]
  acciones: AccionesTarjeta
}) {
  const [plegada, setPlegada] = useState(etapa.plegada)
  const [creando, setCreando] = useState(false)
  const { setNodeRef, isOver } = useDroppable({ id: `col-${etapa.id}` })
  const total = tarjetas.reduce((s, t) => s + t.ingreso, 0)

  if (plegada) {
    return (
      <div ref={setNodeRef}
        className={`shrink-0 w-11 rounded-lg py-3 flex flex-col items-center gap-3 cursor-pointer ${isOver ? 'bg-marca/10' : 'bg-slate-100'}`}
        onClick={() => setPlegada(false)} title="Mostrar columna">
        <ChevronsLeftRight size={16} className="text-slate-500" />
        <span className="text-xs text-slate-500 font-medium">{tarjetas.length}</span>
        <span className="text-sm font-medium text-slate-700 [writing-mode:vertical-rl]">{etapa.nombre}</span>
      </div>
    )
  }

  return (
    <section className={`shrink-0 w-72 rounded-lg flex flex-col max-h-[calc(100vh-11rem)] ${isOver ? 'bg-marca/10' : 'bg-slate-100'}`}>
      <header className="px-3 pt-3 pb-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-700 truncate">{etapa.nombre}</h2>
          <div className="flex items-center">
            <button type="button" aria-label="Plegar columna" title="Plegar columna" onClick={() => setPlegada(true)}
              className="p-1 rounded text-slate-400 hover:bg-white hover:text-slate-700">
              <ChevronsRightLeft size={15} />
            </button>
            <button type="button" aria-label={`Nueva oportunidad en ${etapa.nombre}`} title="Nueva oportunidad"
              onClick={() => setCreando(true)}
              className="p-1 rounded text-slate-400 hover:bg-white hover:text-marca">
              <Plus size={16} />
            </button>
          </div>
        </div>
        <div className="flex items-center justify-between text-xs text-slate-500 mt-1">
          <span>{tarjetas.length} {tarjetas.length === 1 ? 'oportunidad' : 'oportunidades'}</span>
          <span className="font-medium text-slate-600 tabular-nums">{clpCorto(total)}</span>
        </div>
        <div className={`h-1 mt-2 rounded-full ${etapa.esGanada ? 'bg-emerald-400' : 'bg-marca/30'}`} />
      </header>

      <div ref={setNodeRef} className="flex-1 overflow-y-auto px-2 pb-3 space-y-2 min-h-24">
        {creando && <CreacionRapida etapaId={etapa.id} onCerrar={() => setCreando(false)} />}
        <SortableContext items={tarjetas.map((t) => `op-${t.id}`)} strategy={verticalListSortingStrategy}>
          {tarjetas.map((t) => <TarjetaOrdenable key={t.id} t={t} acciones={acciones} />)}
        </SortableContext>
        {tarjetas.length === 0 && !creando && (
          <p className="text-xs text-slate-400 text-center py-6">Arrastra una tarjeta aquí</p>
        )}
      </div>
    </section>
  )
}
