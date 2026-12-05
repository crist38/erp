'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Trash2 } from 'lucide-react'
import { guardarMovimientos, type TipoManual } from '@/app/actions/bodega'
import { botonClass, Campo, inputClass } from '@/app/components/ui'

interface ProductoOpcion { id: number; codigo: string | null; nombre: string; unidad: string }
interface Linea { clave: number; productoId: number | ''; cantidad: string; costo: string }

const etiqueta = (p: ProductoOpcion) => (p.codigo ? `${p.codigo} · ${p.nombre}` : p.nombre)

export function MovimientoForm({ tipo, bodegas, productos }: {
  tipo: TipoManual
  bodegas: { id: number; nombre: string; esMerma: boolean }[]
  productos: ProductoOpcion[]
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const normales = bodegas.filter((b) => !b.esMerma)
  const principal = normales[0]?.id ?? ''
  const taller = normales[1]?.id ?? ''
  const [desde, setDesde] = useState<number | ''>(tipo === 'entrada' ? '' : principal)
  const [hacia, setHacia] = useState<number | ''>(tipo === 'traspaso' ? taller : tipo === 'entrada' ? principal : '')
  const [documento, setDocumento] = useState('')
  const [notas, setNotas] = useState('')
  const [lineas, setLineas] = useState<Linea[]>([{ clave: 1, productoId: '', cantidad: '', costo: '' }])

  const porId = new Map(productos.map((p) => [p.id, p]))
  const cambiar = (clave: number, c: Partial<Linea>) => setLineas((ls) => ls.map((l) => (l.clave === clave ? { ...l, ...c } : l)))
  const agregar = () => setLineas((ls) => [...ls, { clave: Math.max(0, ...ls.map((l) => l.clave)) + 1, productoId: '', cantidad: '', costo: '' }])

  // El producto se elige escribiendo: el texto debe coincidir con una opción de la lista
  const elegir = (clave: number, texto: string) => {
    const p = productos.find((x) => etiqueta(x) === texto)
    cambiar(clave, { productoId: p ? p.id : '' })
  }

  const guardar = () => {
    setError('')
    start(async () => {
      const r = await guardarMovimientos({
        tipo, desdeBodegaId: desde || null, haciaBodegaId: hacia || null, documento, notas,
        lineas: lineas.filter((l) => l.productoId).map((l) => ({
          productoId: Number(l.productoId), cantidad: Number(l.cantidad.replace(',', '.')),
          costoUnitario: l.costo ? Number(l.costo.replace(',', '.')) : null,
        })),
      })
      if (r.error) setError(r.error)
      else router.push('/bodega')
    })
  }

  if (!productos.length) {
    return <p className="text-sm text-slate-600 bg-white rounded-lg p-4 shadow-sm">No hay productos con control de stock. Márquelos en Productos o cargue los insumos con <code>npm run semilla-bodega</code>.</p>
  }

  return (
    <div className="bg-white rounded-lg shadow-sm p-4 sm:p-6 space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {tipo !== 'entrada' && (
          <Campo label={tipo === 'merma' ? 'Bodega donde se perdió' : 'Desde la bodega'}>
            <select value={desde} onChange={(e) => setDesde(Number(e.target.value) || '')} className={inputClass}>
              {normales.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
            </select>
          </Campo>
        )}
        {(tipo === 'entrada' || tipo === 'traspaso') && (
          <Campo label="Hacia la bodega">
            <select value={hacia} onChange={(e) => setHacia(Number(e.target.value) || '')} className={inputClass}>
              {normales.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
            </select>
          </Campo>
        )}
        <Campo label={tipo === 'entrada' ? 'Documento (factura, guía, cotización)' : 'Documento o referencia'}>
          <input value={documento} onChange={(e) => setDocumento(e.target.value)} className={inputClass}
            placeholder={tipo === 'entrada' ? 'Ej: Veratec OPP-730079' : 'Opcional'} />
        </Campo>
        <Campo label="Notas">
          <input value={notas} onChange={(e) => setNotas(e.target.value)} className={inputClass} placeholder="Opcional" />
        </Campo>
      </div>

      <datalist id="productos-stock">
        {productos.map((p) => <option key={p.id} value={etiqueta(p)} />)}
      </datalist>

      <div>
        <div className="grid grid-cols-[1fr_8rem_auto] sm:grid-cols-[1fr_8rem_9rem_auto] gap-2 text-xs font-medium text-slate-600 mb-1">
          <span>Producto</span><span>Cantidad</span>
          {tipo === 'entrada' && <span className="hidden sm:block">Costo unitario (CLP)</span>}
        </div>
        <div className="space-y-2">
          {lineas.map((l) => {
            const p = l.productoId ? porId.get(l.productoId) : undefined
            return (
              <div key={l.clave} className="grid grid-cols-[1fr_8rem_auto] sm:grid-cols-[1fr_8rem_9rem_auto] gap-2 items-center">
                <input list="productos-stock" defaultValue={p ? etiqueta(p) : ''} onChange={(e) => elegir(l.clave, e.target.value)}
                  placeholder="Escriba para buscar..." aria-label="Producto"
                  className={`${inputClass} ${l.productoId === '' ? '' : 'border-emerald-300'}`} />
                <div className="relative">
                  <input value={l.cantidad} onChange={(e) => cambiar(l.clave, { cantidad: e.target.value })} inputMode="decimal"
                    aria-label="Cantidad" className={`${inputClass} pr-14`} />
                  {p && <span className="absolute right-2 top-2 text-xs text-slate-400 truncate max-w-[3.5rem]">{p.unidad}</span>}
                </div>
                {tipo === 'entrada' && (
                  <input value={l.costo} onChange={(e) => cambiar(l.clave, { costo: e.target.value })} inputMode="decimal"
                    aria-label="Costo unitario" placeholder="Opcional" className={`${inputClass} hidden sm:block`} />
                )}
                <button type="button" onClick={() => setLineas((ls) => (ls.length > 1 ? ls.filter((x) => x.clave !== l.clave) : ls))}
                  aria-label="Quitar línea" className="p-2 text-slate-400 hover:text-red-600"><Trash2 size={16} /></button>
              </div>
            )
          })}
        </div>
        <button type="button" onClick={agregar} className="mt-2 inline-flex items-center gap-1 text-sm text-marca hover:underline">
          <Plus size={14} /> Agregar producto
        </button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex items-center gap-3">
        <button type="button" onClick={guardar} disabled={pending} className={botonClass}>{pending ? 'Guardando...' : 'Guardar'}</button>
      </div>
    </div>
  )
}
