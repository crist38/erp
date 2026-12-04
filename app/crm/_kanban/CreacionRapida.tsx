'use client'

import { useState, useTransition } from 'react'
import { crearRapido } from '@/app/actions/crm'
import { SelectorCliente, type ValorCliente } from '@/app/components/SelectorCliente'
import { botonClass, inputClass } from '@/app/components/ui'

/** Formulario corto en la parte superior de una columna: título, cliente y monto. */
export function CreacionRapida({ etapaId, onCerrar }: { etapaId: number; onCerrar: () => void }) {
  const [titulo, setTitulo] = useState('')
  const [cliente, setCliente] = useState<ValorCliente>({ contactoId: null, texto: '' })
  const [ingreso, setIngreso] = useState('')
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  const enviar = (e: React.FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const r = await crearRapido(etapaId, { titulo, contactoId: cliente.contactoId, cliente: cliente.texto, ingreso })
      if (r.error) setError(r.error)
      else onCerrar()
    })
  }

  return (
    <form onSubmit={enviar} onKeyDown={(e) => e.key === 'Escape' && onCerrar()}
      className="bg-white rounded-md border border-marca/40 shadow-sm p-3 space-y-2">
      {error && <div className="text-xs p-2 rounded bg-red-50 text-red-600">{error}</div>}
      <input value={titulo} onChange={(e) => setTitulo(e.target.value)} autoFocus required
        placeholder="Ej.: Termopaneles casa Pérez" className={inputClass} />
      <SelectorCliente onChange={setCliente} />
      <input value={ingreso} onChange={(e) => setIngreso(e.target.value)} inputMode="numeric"
        placeholder="Monto estimado ($)" className={inputClass} />
      <div className="flex items-center gap-2">
        <button type="submit" disabled={pending} className={`${botonClass} !px-3 !py-1.5`}>
          {pending ? 'Agregando...' : 'Agregar'}
        </button>
        <button type="button" onClick={onCerrar} className="text-sm text-slate-600 hover:underline">Cancelar</button>
      </div>
    </form>
  )
}
