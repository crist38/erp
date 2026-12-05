'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { guardarConteo } from '@/app/actions/bodega'
import { botonClass, Campo, inputClass } from '@/app/components/ui'
import { cantidad } from '@/lib/bodega/formato'

interface Fila { id: number; codigo: string | null; nombre: string; unidad: string; categoria: string | null; actual: number }

export function ConteoForm({ bodegaId, filas }: { bodegaId: number; filas: Fila[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [contado, setContado] = useState<Record<number, string>>({})
  const [documento, setDocumento] = useState('')
  const [filtro, setFiltro] = useState('')
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  const num = (s: string | undefined) => (s === undefined || s.trim() === '' ? null : Number(s.replace(',', '.')))
  const visibles = filas.filter((f) => !filtro || `${f.codigo ?? ''} ${f.nombre}`.toLowerCase().includes(filtro.toLowerCase()))
  const cambios = filas.filter((f) => { const n = num(contado[f.id]); return n !== null && Number.isFinite(n) && n !== f.actual })

  const guardar = () => {
    setMensaje(null)
    const lineas = filas.map((f) => ({ productoId: f.id, contado: num(contado[f.id]) }))
      .filter((l): l is { productoId: number; contado: number } => l.contado !== null)
    if (lineas.some((l) => !Number.isFinite(l.contado) || l.contado < 0)) {
      setMensaje({ tipo: 'error', texto: 'Hay cantidades que no son números válidos.' })
      return
    }
    start(async () => {
      const r = await guardarConteo({ bodegaId, documento, lineas })
      if (r.error) setMensaje({ tipo: 'error', texto: r.error })
      else {
        setContado({})
        setMensaje({ tipo: 'ok', texto: r.registrados ? `Conteo guardado: ${r.registrados} producto(s) ajustado(s).` : 'Conteo guardado: todo cuadraba.' })
        router.refresh()
      }
    })
  }

  if (!filas.length) {
    return <p className="text-sm text-slate-600 bg-white rounded-lg p-4 shadow-sm">No hay productos con control de stock. Márquelos en Productos o cargue los insumos con <code>npm run semilla-bodega</code>.</p>
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-end">
        <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar productos..." className={`${inputClass} max-w-xs`} />
        <Campo label="Documento" className="w-64">
          <input value={documento} onChange={(e) => setDocumento(e.target.value)} placeholder="Ej: Conteo inicial diciembre" className={inputClass} />
        </Campo>
      </div>
      <div className="bg-white rounded-lg shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600 text-left">
            <tr>
              <th className="px-3 py-2 font-medium">Producto</th>
              <th className="px-3 py-2 font-medium text-right">En sistema</th>
              <th className="px-3 py-2 font-medium w-36">Contado</th>
              <th className="px-3 py-2 font-medium text-right">Diferencia</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((f, i) => {
              const n = num(contado[f.id])
              const dif = n !== null && Number.isFinite(n) ? Math.round((n - f.actual) * 1000) / 1000 : null
              const nuevaCat = i === 0 || visibles[i - 1].categoria !== f.categoria
              return [
                nuevaCat && (
                  <tr key={`c-${f.id}`}><td colSpan={4} className="px-3 pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{f.categoria ?? 'Sin categoría'}</td></tr>
                ),
                <tr key={f.id} className="border-t border-slate-100">
                  <td className="px-3 py-1.5">{f.codigo && <span className="text-slate-400 mr-1">{f.codigo}</span>}{f.nombre}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-slate-500">{cantidad(f.actual)} {f.unidad}</td>
                  <td className="px-3 py-1.5">
                    <input value={contado[f.id] ?? ''} onChange={(e) => setContado((c) => ({ ...c, [f.id]: e.target.value }))}
                      inputMode="decimal" aria-label={`Contado de ${f.nombre}`} className={`${inputClass} py-1`} />
                  </td>
                  <td className={`px-3 py-1.5 text-right tabular-nums ${dif === null || dif === 0 ? 'text-slate-400' : dif > 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                    {dif === null ? '' : dif > 0 ? `+${cantidad(dif)}` : cantidad(dif)}
                  </td>
                </tr>,
              ]
            })}
          </tbody>
        </table>
      </div>
      {mensaje && <p className={`text-sm ${mensaje.tipo === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>{mensaje.texto}</p>}
      <div className="flex items-center gap-3">
        <button type="button" onClick={guardar} disabled={pending} className={botonClass}>{pending ? 'Guardando...' : 'Guardar conteo'}</button>
        <span className="text-sm text-slate-500">{cambios.length} con diferencia</span>
      </div>
    </div>
  )
}
