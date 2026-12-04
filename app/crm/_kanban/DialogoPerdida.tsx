'use client'

import { useState } from 'react'
import type { Tarjeta } from '@/app/actions/crm'
import { Campo, inputClass } from '@/app/components/ui'

/** Pide el motivo antes de marcar una oportunidad como perdida. */
export function DialogoPerdida({ tarjeta, motivos, onConfirmar, onCerrar }: {
  tarjeta: Pick<Tarjeta, 'titulo'>
  motivos: { id: number; nombre: string }[]
  onConfirmar: (motivoId: number | null, comentario: string) => void
  onCerrar: () => void
}) {
  const [motivoId, setMotivoId] = useState('')
  const [comentario, setComentario] = useState('')

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" onClick={onCerrar}>
      <div role="dialog" aria-modal="true" aria-labelledby="titulo-perdida"
        className="bg-white rounded-lg shadow-xl w-full max-w-md p-5 space-y-4"
        onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onCerrar()}>
        <div>
          <h2 id="titulo-perdida" className="font-semibold text-slate-800">Marcar como perdida</h2>
          <p className="text-sm text-slate-500 mt-0.5">{tarjeta.titulo}</p>
        </div>
        <Campo label="Motivo">
          <select value={motivoId} onChange={(e) => setMotivoId(e.target.value)} className={inputClass} autoFocus>
            <option value="">Sin motivo</option>
            {motivos.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
          </select>
        </Campo>
        <Campo label="Comentario">
          <textarea value={comentario} onChange={(e) => setComentario(e.target.value)} rows={3} className={inputClass} />
        </Campo>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCerrar} className="px-4 py-2 text-sm text-slate-600 hover:underline">Cancelar</button>
          <button type="button" onClick={() => onConfirmar(Number(motivoId) || null, comentario)}
            className="px-4 py-2 rounded-md text-sm font-medium bg-red-600 hover:bg-red-700 text-white">
            Marcar perdida
          </button>
        </div>
      </div>
    </div>
  )
}
