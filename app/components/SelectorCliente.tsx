'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { X } from 'lucide-react'
import { buscarClientes } from '@/app/actions/crm'
import { inputClass } from '@/app/components/ui'

export interface ValorCliente {
  contactoId: number | null
  texto: string
}

/**
 * Campo de cliente con búsqueda: al elegir un resultado queda enlazado al contacto;
 * si solo se escribe un nombre, queda como texto libre (lead sin cliente registrado).
 * Con `nombreCampo` agrega inputs ocultos contactoId y <nombreCampo> para formularios.
 */
export function SelectorCliente({ inicial, onChange, nombreCampo, placeholder = 'Cliente (busca por nombre o RUT)', autoFocus }: {
  inicial?: ValorCliente
  onChange?: (v: ValorCliente) => void
  nombreCampo?: string
  placeholder?: string
  autoFocus?: boolean
}) {
  const [valor, setValor] = useState<ValorCliente>(inicial ?? { contactoId: null, texto: '' })
  const [resultados, setResultados] = useState<{ id: number; nombre: string; rut: string | null }[]>([])
  const [abierto, setAbierto] = useState(false)
  const [, startTransition] = useTransition()
  const consulta = useRef(0)

  const cambiar = (v: ValorCliente) => {
    setValor(v)
    onChange?.(v)
  }

  useEffect(() => {
    if (valor.contactoId || valor.texto.trim().length < 2) {
      setResultados([])
      return
    }
    const n = ++consulta.current
    const t = setTimeout(() => {
      startTransition(async () => {
        const r = await buscarClientes(valor.texto)
        if (n === consulta.current) setResultados(r)
      })
    }, 250)
    return () => clearTimeout(t)
  }, [valor])

  return (
    <div className="relative">
      {nombreCampo && (
        <>
          <input type="hidden" name="contactoId" value={valor.contactoId ?? ''} />
          <input type="hidden" name={nombreCampo} value={valor.contactoId ? '' : valor.texto} />
        </>
      )}
      {valor.contactoId ? (
        <div className={`${inputClass} flex items-center justify-between gap-2 bg-sky-50`}>
          <span className="truncate">{valor.texto}</span>
          <button type="button" aria-label="Quitar cliente" className="text-slate-500 hover:text-slate-800"
            onClick={() => cambiar({ contactoId: null, texto: '' })}>
            <X size={14} />
          </button>
        </div>
      ) : (
        <input value={valor.texto} placeholder={placeholder} autoFocus={autoFocus} className={inputClass}
          onChange={(e) => { cambiar({ contactoId: null, texto: e.target.value }); setAbierto(true) }}
          onFocus={() => setAbierto(true)}
          onBlur={() => setTimeout(() => setAbierto(false), 150)} />
      )}
      {abierto && !valor.contactoId && resultados.length > 0 && (
        <ul className="absolute z-30 mt-1 w-full max-h-60 overflow-auto bg-white border border-slate-200 rounded-md shadow-lg text-sm">
          {resultados.map((r) => (
            <li key={r.id}>
              <button type="button" className="w-full text-left px-3 py-2 hover:bg-slate-50"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { cambiar({ contactoId: r.id, texto: r.nombre }); setAbierto(false) }}>
                <span className="block truncate">{r.nombre}</span>
                {r.rut && <span className="text-xs text-slate-500">{r.rut}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
