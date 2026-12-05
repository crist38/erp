'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { AlertTriangle, FileUp } from 'lucide-react'
import { crearVentaWinperfil, leerPdfWinperfil, type LecturaWinperfil } from '@/app/actions/ventas/ventas'
import { SelectorCliente, type ValorCliente } from '@/app/components/SelectorCliente'
import { botonClass, Campo, inputClass } from '@/app/components/ui'
import { clp } from '@/lib/formato'

export function FormWinperfil({ oportunidad }: { oportunidad: { id: number; titulo: string } | null }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [archivo, setArchivo] = useState<File | null>(null)
  const [datos, setDatos] = useState<LecturaWinperfil | null>(null)
  const [error, setError] = useState('')
  const [tipo, setTipo] = useState<'ventanas_pvc' | 'ventanas_aluminio' | ''>('')
  const [cliente, setCliente] = useState<ValorCliente>({ contactoId: null, texto: '' })
  const [obra, setObra] = useState(oportunidad?.titulo ?? '')
  const [fechaEntrega, setFechaEntrega] = useState('')

  const leer = (f: File) => {
    setArchivo(f); setDatos(null); setError('')
    start(async () => {
      const fd = new FormData()
      fd.set('archivo', f)
      const r = await leerPdfWinperfil(fd)
      if (r.error || !r.datos) { setError(r.error ?? 'No se pudo leer el PDF.'); return }
      setDatos(r.datos)
      setTipo(r.datos.linea === 'pvc' ? 'ventanas_pvc' : r.datos.linea === 'aluminio' ? 'ventanas_aluminio' : '')
      // Si hay un cliente con ese nombre exacto se elige; si no, queda el nombre para crearlo
      const exacto = r.datos.clientes.find((c) => c.nombre.toLowerCase() === r.datos!.cliente?.toLowerCase())
      setCliente(exacto ? { contactoId: exacto.id, texto: exacto.nombre } : { contactoId: null, texto: r.datos.cliente ?? '' })
      if (r.datos.obra && !oportunidad) setObra(r.datos.obra)
    })
  }

  const crear = () => {
    if (!archivo || !datos) return
    if (!tipo) { setError('Elija si son ventanas de PVC o de aluminio.'); return }
    if (!cliente.contactoId && !cliente.texto.trim()) { setError('Elija o escriba el cliente.'); return }
    setError('')
    start(async () => {
      const fd = new FormData()
      fd.set('archivo', archivo)
      fd.set('tipo', tipo)
      if (cliente.contactoId) fd.set('contactoId', String(cliente.contactoId))
      else fd.set('clienteTexto', cliente.texto)
      if (oportunidad) fd.set('oportunidadId', String(oportunidad.id))
      fd.set('obra', obra)
      fd.set('fechaEntrega', fechaEntrega)
      const r = await crearVentaWinperfil(fd)
      if (r.error || !r.id) setError(r.error ?? 'No se pudo crear la venta.')
      else router.push(`/ventas/${r.id}`)
    })
  }

  return (
    <div className="space-y-4">
      <label className="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600 cursor-pointer hover:border-marca">
        <FileUp size={24} className="text-marca" />
        {archivo ? <span className="font-medium">{archivo.name}</span> : <span>Elija el presupuesto PDF de WinPerfil</span>}
        <span className="text-xs text-slate-400">{pending && !datos ? 'Leyendo...' : 'Hasta 15 MB'}</span>
        <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => e.target.files?.[0] && leer(e.target.files[0])} />
      </label>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {datos && (
        <>
          {datos.repetido && (
            <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
              <AlertTriangle size={16} /> Este presupuesto ya está cargado en la venta
              <Link href={`/ventas/${datos.repetido.id}`} className="underline">{datos.repetido.numero}</Link>.
            </p>
          )}
          {datos.avisos.map((a) => (
            <p key={a} className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
              <AlertTriangle size={16} /> {a}
            </p>
          ))}

          <div className="bg-white rounded-lg shadow-sm p-4 grid gap-4 sm:grid-cols-2">
            <Campo label="Presupuesto WinPerfil"><div className="text-sm text-slate-800 py-2">{datos.numero ?? '—'}{datos.fecha && ` · ${datos.fecha.split('-').reverse().join('-')}`}</div></Campo>
            <Campo label="Tipo de ventanas">
              <select value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)} className={inputClass}>
                <option value="">Elegir...</option>
                <option value="ventanas_pvc">Ventanas PVC</option>
                <option value="ventanas_aluminio">Ventanas aluminio</option>
              </select>
            </Campo>
            <div className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Cliente{datos.cliente && <span className="font-normal text-slate-400"> (en el PDF: {datos.cliente})</span>}
              <SelectorCliente key={datos.numero ?? 'x'} inicial={cliente} onChange={setCliente} />
              {!cliente.contactoId && cliente.texto && <span className="font-normal text-slate-500">Se creará el cliente &quot;{cliente.texto}&quot;.</span>}
            </div>
            <Campo label="Obra"><input value={obra} onChange={(e) => setObra(e.target.value)} className={inputClass} /></Campo>
            <Campo label="Fecha de entrega"><input value={fechaEntrega} onChange={(e) => setFechaEntrega(e.target.value)} placeholder="Opcional" className={inputClass} /></Campo>
            {oportunidad && <Campo label="Oportunidad del CRM"><div className="text-sm text-slate-800 py-2">{oportunidad.titulo}</div></Campo>}
          </div>

          <div className="bg-white rounded-lg shadow-sm overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-left">
                <tr>
                  <th className="px-3 py-2 font-medium">Pos.</th>
                  <th className="px-3 py-2 font-medium">Ventana</th>
                  <th className="px-3 py-2 font-medium">Medida</th>
                  <th className="px-3 py-2 font-medium text-right">Uds.</th>
                  <th className="px-3 py-2 font-medium text-right">Valor neto</th>
                  <th className="px-3 py-2 font-medium text-right">Total neto</th>
                </tr>
              </thead>
              <tbody>
                {datos.ventanas.map((w) => (
                  <tr key={w.posicion} className="border-t border-slate-100 align-top">
                    <td className="px-3 py-2 text-slate-500">V{w.posicion}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-700">{w.descripcion}</div>
                      <div className="text-xs text-slate-500">{[w.fabricante, w.serie, w.color].filter(Boolean).join(' · ')}</div>
                      {w.superficie && <div className="text-xs text-slate-400">{w.superficie}</div>}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{w.medida}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{w.cantidad}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{clp(w.valorNeto)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{clp(w.totalNeto)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                {!!datos.descuento && <tr><td colSpan={5} className="px-3 py-1.5 text-right text-slate-500">Descuento</td><td className="px-3 py-1.5 text-right tabular-nums">-{clp(datos.descuento)}</td></tr>}
                <tr className="border-t border-slate-200"><td colSpan={5} className="px-3 py-1.5 text-right text-slate-500">Neto</td><td className="px-3 py-1.5 text-right tabular-nums">{clp(datos.neto)}</td></tr>
                <tr><td colSpan={5} className="px-3 py-1.5 text-right text-slate-500">IVA</td><td className="px-3 py-1.5 text-right tabular-nums">{clp(datos.iva)}</td></tr>
                <tr className="font-semibold"><td colSpan={5} className="px-3 py-1.5 text-right">Total con IVA</td><td className="px-3 py-1.5 text-right tabular-nums">{clp(datos.total)}</td></tr>
              </tfoot>
            </table>
          </div>

          <button type="button" onClick={crear} disabled={pending} className={botonClass}>
            {pending ? 'Creando...' : 'Crear cotización'}
          </button>
        </>
      )}
    </div>
  )
}
