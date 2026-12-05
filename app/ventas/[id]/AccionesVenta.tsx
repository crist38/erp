'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Trash2, Upload } from 'lucide-react'
import { agregarAbono, cambiarEstadoVenta, guardarFactura, quitarAbono, subirAdjunto } from '@/app/actions/ventas/ventas'
import { inputClass } from '@/app/components/ui'
import type { EstadoVenta } from '@/lib/db/schema'
import { MEDIOS_PAGO, hoyISO } from '@/lib/cotizador/abonos'
import { clp } from '@/lib/formato'

const boton = 'px-3 py-1.5 rounded-md text-sm border disabled:opacity-60'
const principal = `${boton} bg-marca border-marca text-white hover:bg-marca-oscuro`
const secundario = `${boton} border-slate-200 bg-white text-slate-700 hover:border-marca hover:text-marca`

// Botones de la ficha según el estado
const SIGUIENTES: Record<EstadoVenta, { estado: EstadoVenta; label: string; principal?: boolean; pregunta?: string }[]> = {
  borrador: [
    { estado: 'confirmada', label: 'Confirmar venta', principal: true, pregunta: '¿Confirmar la venta? Las cotizaciones del cotizador crean además sus órdenes de fabricación.' },
    { estado: 'enviada', label: 'Marcar enviada' },
    { estado: 'cancelada', label: 'Cancelar', pregunta: '¿Cancelar esta cotización?' },
  ],
  enviada: [
    { estado: 'confirmada', label: 'Confirmar venta', principal: true, pregunta: '¿Confirmar la venta? Las cotizaciones del cotizador crean además sus órdenes de fabricación.' },
    { estado: 'cancelada', label: 'Cancelar', pregunta: '¿Cancelar esta cotización?' },
  ],
  confirmada: [
    { estado: 'lista_entrega', label: 'Lista para entrega', principal: true },
    { estado: 'cancelada', label: 'Cancelar', pregunta: '¿Cancelar esta venta confirmada? Las órdenes de fabricación ya creadas no se anulan solas.' },
  ],
  en_fabricacion: [
    { estado: 'lista_entrega', label: 'Lista para entrega', principal: true },
    { estado: 'cancelada', label: 'Cancelar', pregunta: '¿Cancelar esta venta? Las órdenes de fabricación ya creadas no se anulan solas.' },
  ],
  lista_entrega: [
    { estado: 'entregada', label: 'Marcar entregada', principal: true },
  ],
  entregada: [],
  cancelada: [{ estado: 'borrador', label: 'Reabrir como cotización' }],
}

export function AccionesVenta({ id, estado }: { id: number; estado: EstadoVenta }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const cambiar = (e: EstadoVenta, pregunta?: string) => {
    if (pregunta && !confirm(pregunta)) return
    setError('')
    start(async () => {
      const r = await cambiarEstadoVenta(id, e)
      if (r.error) setError(r.error)
      else {
        if (r.aviso) alert(r.aviso)
        router.refresh()
      }
    })
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {SIGUIENTES[estado].map((s) => (
        <button key={s.estado} type="button" disabled={pending} onClick={() => cambiar(s.estado, s.pregunta)}
          className={s.principal ? principal : secundario}>{s.label}</button>
      ))}
      {error && <span className="text-sm text-red-600 w-full text-right">{error}</span>}
    </div>
  )
}

export function Factura({ ventaId, folio, fecha, puedeFacturar }: {
  ventaId: number; folio: string | null; fecha: string | null; puedeFacturar: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [editando, setEditando] = useState(false)
  const [f, setF] = useState(folio ?? '')
  const [d, setD] = useState(fecha ?? hoyISO())
  const [error, setError] = useState('')
  const guardar = () => start(async () => {
    const r = await guardarFactura(ventaId, f, d)
    if (r.error) setError(r.error)
    else { setEditando(false); setError(''); router.refresh() }
  })
  return (
    <section className="bg-white rounded-lg shadow-sm p-4">
      <h2 className="text-sm font-semibold text-slate-600 mb-2">Factura del SII</h2>
      {!editando ? (
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className={folio ? 'text-slate-800' : 'text-slate-400'}>
            {folio ? `N° ${folio}${fecha ? ` del ${fecha.split('-').reverse().join('-')}` : ''}` : puedeFacturar ? 'Sin facturar' : 'Se factura al confirmar la venta'}
          </span>
          {puedeFacturar && <button type="button" onClick={() => setEditando(true)} className="text-marca hover:underline">{folio ? 'Cambiar' : 'Anotar folio'}</button>}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-slate-500">Emita la factura en el portal del SII y anote aquí su folio.</p>
          <div className="flex gap-2">
            <input value={f} onChange={(e) => setF(e.target.value)} placeholder="Folio" inputMode="numeric" className={inputClass} aria-label="Folio" />
            <input type="date" value={d} onChange={(e) => setD(e.target.value)} className={inputClass} aria-label="Fecha de la factura" />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={pending} onClick={guardar} className={principal}>Guardar</button>
            <button type="button" onClick={() => setEditando(false)} className={secundario}>Cancelar</button>
          </div>
        </div>
      )}
    </section>
  )
}

export function Abonos({ ventaId, total, abonado, abonos }: {
  ventaId: number; total: number; abonado: number
  abonos: { id: number; fecha: string; monto: number; medio: string }[]
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [nuevo, setNuevo] = useState<{ fecha: string; monto: string; medio: string } | null>(null)
  const [error, setError] = useState('')
  const agregar = () => nuevo && start(async () => {
    const r = await agregarAbono(ventaId, { fecha: nuevo.fecha, monto: Number(nuevo.monto.replace(/\./g, '')), medio: nuevo.medio })
    if (r.error) setError(r.error)
    else { setNuevo(null); setError(''); router.refresh() }
  })
  const quitar = (id: number) => {
    if (!confirm('¿Eliminar este abono?')) return
    start(async () => { await quitarAbono(id); router.refresh() })
  }
  return (
    <section className="bg-white rounded-lg shadow-sm p-4">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-semibold text-slate-600">Abonos</h2>
        <span className="text-sm text-slate-500">Saldo <b className="text-slate-800 tabular-nums">{clp(total - abonado)}</b></span>
      </div>
      {abonos.length > 0 && (
        <table className="w-full text-sm mb-2">
          <tbody>
            {abonos.map((a) => (
              <tr key={a.id} className="border-t border-slate-100">
                <td className="py-1.5 text-slate-500 tabular-nums">{a.fecha.split('-').reverse().join('-')}</td>
                <td className="py-1.5">{a.medio}</td>
                <td className="py-1.5 text-right tabular-nums">{clp(a.monto)}</td>
                <td className="py-1.5 w-8 text-right">
                  <button type="button" onClick={() => quitar(a.id)} disabled={pending} aria-label="Eliminar abono" className="p-1 text-slate-400 hover:text-red-600"><Trash2 size={14} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {nuevo ? (
        <div className="flex flex-wrap gap-2 items-center">
          <input type="date" value={nuevo.fecha} onChange={(e) => setNuevo({ ...nuevo, fecha: e.target.value })} className={`${inputClass} !w-auto`} aria-label="Fecha del abono" />
          <input value={nuevo.monto} onChange={(e) => setNuevo({ ...nuevo, monto: e.target.value })} placeholder="Monto" inputMode="numeric" className={`${inputClass} !w-32`} aria-label="Monto del abono" />
          <select value={nuevo.medio} onChange={(e) => setNuevo({ ...nuevo, medio: e.target.value })} className={`${inputClass} !w-auto`} aria-label="Medio de pago">
            {MEDIOS_PAGO.map((m) => <option key={m}>{m}</option>)}
          </select>
          <button type="button" disabled={pending} onClick={agregar} className={principal}>Agregar</button>
          <button type="button" onClick={() => setNuevo(null)} className={secundario}>Cancelar</button>
        </div>
      ) : (
        <button type="button" onClick={() => setNuevo({ fecha: hoyISO(), monto: '', medio: MEDIOS_PAGO[0] })}
          className="inline-flex items-center gap-1 text-sm text-marca hover:underline"><Plus size={14} /> Agregar abono</button>
      )}
      {error && <p className="text-sm text-red-600 mt-1">{error}</p>}
    </section>
  )
}

export function SubirAdjunto({ ventaId }: { ventaId: number }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const subir = (archivo: File) => start(async () => {
    const fd = new FormData()
    fd.set('archivo', archivo)
    const r = await subirAdjunto(ventaId, fd)
    if (r.error) setError(r.error)
    else { setError(''); router.refresh() }
    if (input.current) input.current.value = ''
  })
  return (
    <div>
      <label className={`${secundario} inline-flex items-center gap-1.5 cursor-pointer`}>
        <Upload size={14} /> {pending ? 'Subiendo...' : 'Subir archivo'}
        <input ref={input} type="file" className="hidden" disabled={pending} onChange={(e) => e.target.files?.[0] && subir(e.target.files[0])} />
      </label>
      {error && <p className="text-sm text-red-600 mt-1">{error}</p>}
    </div>
  )
}
