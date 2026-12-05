'use client'

import { useState, useTransition } from 'react'
import { activarTaller, guardarTalleresOperario } from '@/app/actions/fabricacion'

export function TallerActivo({ id, activo }: { id: number; activo: boolean }) {
  const [pendiente, start] = useTransition()
  return (
    <label className="flex items-center gap-1.5 text-xs text-slate-600">
      <input type="checkbox" defaultChecked={activo} disabled={pendiente}
        onChange={(e) => { const v = e.target.checked; start(async () => { await activarTaller(id, v) }) }} />
      Activo
    </label>
  )
}

export function OperarioTalleres({ usuarioId, nombre, talleres, marcados }: {
  usuarioId: number; nombre: string; talleres: { id: number; nombre: string }[]; marcados: number[]
}) {
  const [sel, setSel] = useState(marcados)
  const [pendiente, start] = useTransition()
  const [guardado, setGuardado] = useState(false)
  const cambiar = (id: number, on: boolean) => {
    const nuevo = on ? [...sel, id] : sel.filter((x) => x !== id)
    setSel(nuevo)
    setGuardado(false)
    start(async () => { await guardarTalleresOperario(usuarioId, nuevo); setGuardado(true) })
  }
  return (
    <div>
      <div className="text-sm font-medium text-slate-700 mb-1">
        {nombre} {pendiente ? <span className="text-xs text-slate-400">guardando…</span> : guardado && <span className="text-xs text-emerald-600">guardado</span>}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {talleres.map((t) => (
          <label key={t.id} className="flex items-center gap-1.5 text-sm text-slate-600">
            <input type="checkbox" checked={sel.includes(t.id)} onChange={(e) => cambiar(t.id, e.target.checked)} />
            {t.nombre}
          </label>
        ))}
      </div>
    </div>
  )
}
