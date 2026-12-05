'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Factory, Upload } from 'lucide-react'
import { crearOrdenesListado, leerListadoVenta, type LecturaListado } from '@/app/actions/fabricacion'

const boton = 'px-3 py-1.5 rounded-md text-sm border disabled:opacity-60'

/** Sube el Listado de montaje de WinPerfil, muestra lo leído y crea las órdenes de fabricación. */
export function ListadoMontaje({ ventaId, yaEnviada }: { ventaId: number; yaEnviada: boolean }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [datos, setDatos] = useState<LecturaListado | null>(null)
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState('')
  const [pendiente, start] = useTransition()

  const leer = (archivo: File) => start(async () => {
    setError(''); setHecho(''); setDatos(null)
    const fd = new FormData()
    fd.set('archivo', archivo)
    const r = await leerListadoVenta(ventaId, fd)
    if (r.error) setError(r.error)
    else setDatos(r.datos ?? null)
    if (input.current) input.current.value = ''
    router.refresh()
  })

  const crear = () => datos && start(async () => {
    if (yaEnviada && !confirm('Esta venta ya tiene órdenes de fabricación. ¿Crear órdenes NUEVAS para todas las ventanas del Listado?')) return
    const r = await crearOrdenesListado(ventaId, datos.adjuntoId)
    if (r.error) return setError(r.error)
    setHecho(`Se crearon ${r.creadas} órdenes de fabricación.`)
    setDatos(null)
    router.refresh()
  })

  return (
    <div className="mt-3">
      <input ref={input} type="file" accept="application/pdf" className="hidden" onChange={(e) => e.target.files?.[0] && leer(e.target.files[0])} />
      <button disabled={pendiente} onClick={() => input.current?.click()}
        className={`${boton} inline-flex items-center gap-1.5 border-slate-200 bg-white text-slate-700 hover:border-marca hover:text-marca`}>
        <Upload size={14} /> {pendiente && !datos ? 'Leyendo…' : 'Subir Listado de montaje (WinPerfil)'}
      </button>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      {hecho && <p className="mt-2 text-sm text-emerald-700">{hecho}</p>}
      {datos && (
        <div className="mt-3 rounded-md border border-slate-200 p-3 text-sm">
          <p className="text-slate-600 mb-2">
            {datos.numero && <>Listado <b>{datos.numero}</b> · </>}{datos.cliente}{datos.obra && <> · {datos.obra}</>} · {datos.ventanas.length} ventanas
          </p>
          <ul className="space-y-1.5 mb-3">
            {datos.ventanas.map((v, i) => (
              <li key={i}>
                <span className="font-medium">{v.posicion}</span> {v.cantidad > 1 && `(${v.cantidad} u.) `}{v.descripcion}
                <div className="text-xs text-slate-500">
                  {[v.serie, v.color, v.medida, `${v.perfiles} perfiles`, `${v.accesorios} accesorios`, v.horas != null ? `${v.horas} h fabricación` : null].filter(Boolean).join(' · ')}
                  {v.termopaneles.length > 0 && <> · Termopaneles: {v.termopaneles.join(', ')}</>}
                </div>
              </li>
            ))}
          </ul>
          {datos.avisos.map((a, i) => <p key={i} className="text-xs text-amber-700">{a}</p>)}
          <button disabled={pendiente} onClick={crear} className={`${boton} inline-flex items-center gap-1.5 bg-marca border-marca text-white hover:bg-marca-oscuro`}>
            <Factory size={14} /> {pendiente ? 'Creando…' : 'Crear órdenes de fabricación'}
          </button>
          <p className="text-xs text-slate-500 mt-1">Una orden por ventana (talleres de PVC o aluminio) y una por cada termopanel (corte de vidrio y termopaneles).</p>
        </div>
      )}
    </div>
  )
}
