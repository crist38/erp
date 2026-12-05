import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ExternalLink, FileText, KanbanSquare } from 'lucide-react'
import { obtenerVenta } from '@/app/actions/ventas/ventas'
import { ChatterRegistro } from '@/app/components/chatter/ChatterRegistro'
import { ESTADO_VENTA_CLASES, ESTADO_VENTA_LABELS, TIPO_VENTA_LABELS } from '@/lib/ventas/estados'
import { clp } from '@/lib/formato'
import { AccionesVenta, Abonos, Factura, SubirAdjunto } from './AccionesVenta'
import { ListadoMontaje } from './Fabricacion'
import { ofsDeVenta } from '@/app/actions/fabricacion'
import { ESTADO_OF_CLASES, ESTADO_OF_LABELS, partesDescripcion } from '@/lib/fabricacion/estados'
import { modoFabricacion } from '@/lib/ventas/modo'

export const dynamic = 'force-dynamic'

const fecha = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeZone: 'America/Santiago' })

// Página del cotizador donde se edita cada tipo
const EDITOR: Record<string, string> = { termopaneles: '/cotizador', formas: '/cotizador/formas', monoliticos: '/cotizador/monolitico' }

export default async function VentaPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id)
  if (!Number.isInteger(id)) notFound()
  const datos = await obtenerVenta(id)
  if (!datos) notFound()
  const { venta, cliente, vendedor, oportunidad, lineas, abonos, adjuntos } = datos
  const abonado = abonos.reduce((s, a) => s + Number(a.monto), 0)
  const editable = venta.estado === 'borrador' || venta.estado === 'enviada'
  const editor = EDITOR[venta.tipo]
  const ofs = await ofsDeVenta(venta.id)
  const esVentanas = venta.tipo === 'ventanas_pvc' || venta.tipo === 'ventanas_aluminio'
  const puedeListado = esVentanas && modoFabricacion() === 'propio' && (venta.estado === 'confirmada' || venta.estado === 'en_fabricacion')

  return (
    <main className="max-w-6xl mx-auto p-4 sm:p-6">
      <Link href="/ventas" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-marca mb-2"><ArrowLeft size={14} /> Ventas</Link>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold text-slate-800">{venta.numero}</h1>
          <span className={`px-2 py-0.5 rounded text-xs ${ESTADO_VENTA_CLASES[venta.estado]}`}>{ESTADO_VENTA_LABELS[venta.estado]}</span>
          <span className="text-sm text-slate-500">{TIPO_VENTA_LABELS[venta.tipo]}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editor && editable && (
            <Link href={`${editor}?editId=${venta.id}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm border border-slate-200 bg-white text-slate-700 hover:border-marca hover:text-marca">
              <ExternalLink size={14} /> Editar en el cotizador
            </Link>
          )}
          <AccionesVenta id={venta.id} estado={venta.estado} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_26rem] items-start">
        <div className="space-y-4">
          <section className="bg-white rounded-lg shadow-sm p-4 grid gap-3 sm:grid-cols-2 text-sm">
            <Dato etiqueta="Cliente">
              <Link href={`/contactos/${cliente.id}`} className="text-marca hover:underline">{cliente.nombre}</Link>
              {cliente.rut && <span className="text-slate-400 ml-1">{cliente.rut}</span>}
            </Dato>
            <Dato etiqueta="Vendedor">{vendedor ?? '—'}</Dato>
            <Dato etiqueta="Obra">{venta.obra || '—'}</Dato>
            <Dato etiqueta="Fecha de entrega">{venta.fechaEntrega || '—'}</Dato>
            <Dato etiqueta="Creada">{fecha.format(venta.creadoEn)}</Dato>
            <Dato etiqueta="Confirmada">{venta.confirmadaEn ? fecha.format(venta.confirmadaEn) : '—'}</Dato>
            {venta.referenciaExterna && <Dato etiqueta="Presupuesto de origen">{venta.referenciaExterna}</Dato>}
            {venta.oportunidadId && (
              <Dato etiqueta="Oportunidad">
                <Link href={`/crm/${venta.oportunidadId}`} className="inline-flex items-center gap-1 text-marca hover:underline">
                  <KanbanSquare size={13} /> {oportunidad ?? `#${venta.oportunidadId}`}
                </Link>
              </Dato>
            )}
          </section>

          <section className="bg-white rounded-lg shadow-sm overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 text-left">
                <tr>
                  <th className="px-3 py-2 font-medium">Descripción</th>
                  <th className="px-3 py-2 font-medium text-right">Cantidad</th>
                  <th className="px-3 py-2 font-medium text-right">Precio</th>
                  <th className="px-3 py-2 font-medium text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {lineas.map((l) => {
                  const [titulo, ...resto] = l.descripcion.split(/\s*[|\n]\s*/)
                  return (
                    <tr key={l.id} className="border-t border-slate-100 align-top">
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-700">{titulo}</div>
                        {resto.length > 0 && <div className="text-xs text-slate-500">{resto.join(' · ')}</div>}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{Number(l.cantidad).toLocaleString('es-CL')}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{clp(l.precioUnitario)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{clp(l.subtotal)}</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot className="text-sm">
                <tr className="border-t border-slate-200"><td colSpan={3} className="px-3 py-1.5 text-right text-slate-500">Neto</td><td className="px-3 py-1.5 text-right tabular-nums">{clp(venta.neto)}</td></tr>
                <tr><td colSpan={3} className="px-3 py-1.5 text-right text-slate-500">IVA 19%</td><td className="px-3 py-1.5 text-right tabular-nums">{clp(venta.iva)}</td></tr>
                <tr className="font-semibold"><td colSpan={3} className="px-3 py-1.5 text-right">Total</td><td className="px-3 py-1.5 text-right tabular-nums">{clp(venta.total)}</td></tr>
              </tfoot>
            </table>
          </section>

          {(ofs.length > 0 || puedeListado) && (
            <section className="bg-white rounded-lg shadow-sm p-4">
              <h2 className="text-sm font-semibold text-slate-600 mb-2">Fabricación</h2>
              {ofs.length ? (
                <ul className="divide-y divide-slate-100 text-sm">
                  {ofs.map((o) => (
                    <li key={o.id} className="py-1.5 flex items-center justify-between gap-3">
                      <span>
                        <Link href={`/fabricacion/${o.id}`} className="text-marca hover:underline">{o.numero}</Link>
                        <span className="text-slate-600 ml-2">{partesDescripcion(o.descripcion).titulo}</span>
                      </span>
                      <span className={`px-2 py-0.5 rounded text-xs whitespace-nowrap ${ESTADO_OF_CLASES[o.estado]}`}>{ESTADO_OF_LABELS[o.estado]}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-slate-400">Sin órdenes de fabricación.</p>}
              {puedeListado && <ListadoMontaje ventaId={venta.id} yaEnviada={ofs.length > 0} />}
            </section>
          )}

          <Abonos ventaId={venta.id} total={Number(venta.total)} abonado={abonado}
            abonos={abonos.map((a) => ({ id: a.id, fecha: a.fecha, monto: Number(a.monto), medio: a.medio }))} />
        </div>

        <div className="space-y-4">
          <Factura ventaId={venta.id} folio={venta.folioFactura} fecha={venta.fechaFactura}
            puedeFacturar={!['borrador', 'enviada', 'cancelada'].includes(venta.estado)} />

          <section className="bg-white rounded-lg shadow-sm p-4">
            <h2 className="text-sm font-semibold text-slate-600 mb-2">Adjuntos</h2>
            {adjuntos.length ? (
              <ul className="space-y-1 mb-3 text-sm">
                {adjuntos.map((a) => (
                  <li key={a.id}>
                    <a href={`/ventas/${venta.id}/adjuntos/${a.id}`} target="_blank" className="inline-flex items-center gap-1.5 text-marca hover:underline">
                      <FileText size={14} /> {a.nombre}
                    </a>
                    <span className="text-xs text-slate-400 ml-1">{Math.ceil(a.tamano / 1024)} KB</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-400 mb-3">Sin adjuntos.</p>}
            <SubirAdjunto ventaId={venta.id} />
          </section>

          <ChatterRegistro modelo="venta" registroId={venta.id} />
        </div>
      </div>
    </main>
  )
}

function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs text-slate-500">{etiqueta}</div>
      <div className="text-slate-800">{children}</div>
    </div>
  )
}
