import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { obtenerOf } from '@/app/actions/fabricacion'
import { getCurrentUser } from '@/app/actions/auth'
import { ChatterRegistro } from '@/app/components/chatter/ChatterRegistro'
import {
  ESTADO_OF_CLASES, ESTADO_OF_LABELS, ESTADO_OT_CLASES, ESTADO_OT_LABELS, TIPO_OF_LABELS, minutosATexto, partesDescripcion,
} from '@/lib/fabricacion/estados'
import { AccionesOt, CancelarOf } from './Acciones'

export const dynamic = 'force-dynamic'

const fechaHora = new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Santiago' })
const num = (n: string | number) => Number(n).toLocaleString('es-CL', { maximumFractionDigits: 3 })

export default async function OrdenPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id)
  const [o, user] = await Promise.all([Number.isInteger(id) ? obtenerOf(id) : null, getCurrentUser()])
  if (!o) notFound()
  const d = partesDescripcion(o.descripcion)
  const puedeTrabajar = user?.rol === 'taller' || user?.rol === 'administracion'
  const abierta = o.estado === 'confirmada' || o.estado === 'en_curso'

  return (
    <main className="max-w-screen-xl mx-auto p-4 sm:p-6">
      <Link href="/fabricacion" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-marca mb-3">
        <ArrowLeft size={15} /> Fabricación
      </Link>

      <div className="bg-white rounded-lg shadow-sm p-5 mb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold text-slate-800">{o.numero}</h1>
              <span className={`px-2 py-0.5 rounded text-xs ${ESTADO_OF_CLASES[o.estado]}`}>{ESTADO_OF_LABELS[o.estado]}</span>
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              {TIPO_OF_LABELS[o.tipo]} · {num(o.cantidad)} u.
              {o.venta && <> · Venta <Link href={`/ventas/${o.venta.id}`} className="text-marca hover:underline">{o.venta.numero}</Link></>}
              {o.cliente && <> · {o.cliente}</>}
              {o.horasPrevistas && <> · {num(o.horasPrevistas)} h previstas</>}
            </p>
          </div>
          {user?.rol === 'administracion' && abierta && <CancelarOf id={o.id} />}
        </div>
        <p className="mt-3 font-medium text-slate-800">{d.titulo}</p>
        {d.detalle && <p className="text-sm text-slate-600">{d.detalle}</p>}
      </div>

      <section className="bg-white rounded-lg shadow-sm mb-4 overflow-x-auto">
        <h2 className="px-4 pt-3 pb-2 font-medium text-slate-700">Órdenes de trabajo</h2>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600 text-left">
            <tr>
              <th className="px-3 py-2 font-medium">Taller</th>
              <th className="px-3 py-2 font-medium">Trabajo</th>
              <th className="px-3 py-2 font-medium">Estado</th>
              <th className="px-3 py-2 font-medium text-right">Tiempo</th>
              <th className="px-3 py-2 font-medium">Terminada</th>
              {puedeTrabajar && <th className="px-3 py-2" />}
            </tr>
          </thead>
          <tbody>
            {o.ots.map((t) => (
              <tr key={t.id} className="border-t border-slate-100 align-top">
                <td className="px-3 py-2 whitespace-nowrap">{t.taller}</td>
                <td className="px-3 py-2 text-slate-600 max-w-md">{partesDescripcion(t.nombre).detalle || t.nombre}</td>
                <td className="px-3 py-2">
                  <span className={`px-2 py-0.5 rounded text-xs ${ESTADO_OT_CLASES[t.estado]}`}>{ESTADO_OT_LABELS[t.estado]}</span>
                  {t.trabajando && <div className="text-xs text-amber-700 mt-0.5">trabajando ahora</div>}
                </td>
                <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                  {minutosATexto(t.minutos)} <span className="text-slate-400">/ {minutosATexto(Number(t.duracionPrevista))}</span>
                </td>
                <td className="px-3 py-2 text-slate-500 whitespace-nowrap">
                  {t.terminadaEn ? <>{fechaHora.format(t.terminadaEn)}{t.terminadaPor && <div className="text-xs">{t.terminadaPor} · {num(t.cantidadHecha)} u.</div>}</> : '—'}
                </td>
                {puedeTrabajar && <td className="px-3 py-2 text-right"><AccionesOt id={t.id} estado={t.estado} cantidad={Number(t.cantidad)} trabajando={t.trabajando} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="bg-white rounded-lg shadow-sm mb-4 overflow-x-auto">
        <h2 className="px-4 pt-3 pb-1 font-medium text-slate-700">Componentes</h2>
        <p className="px-4 pb-2 text-xs text-slate-500">Lo que necesita la orden. Se descontará de bodega en la etapa 4.</p>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600 text-left">
            <tr>
              <th className="px-3 py-2 font-medium">Código</th>
              <th className="px-3 py-2 font-medium">Descripción</th>
              <th className="px-3 py-2 font-medium">Detalle</th>
              <th className="px-3 py-2 font-medium text-right">Cantidad</th>
              <th className="px-3 py-2 font-medium">Producto de bodega</th>
            </tr>
          </thead>
          <tbody>
            {o.componentes.map((c) => (
              <tr key={c.id} className="border-t border-slate-100">
                <td className="px-3 py-1.5 text-slate-500 font-mono text-xs">{c.codigo ?? ''}</td>
                <td className="px-3 py-1.5">{c.descripcion}</td>
                <td className="px-3 py-1.5 text-slate-500">{c.nota ?? ''}</td>
                <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{num(c.cantidad)} {c.unidad}</td>
                <td className="px-3 py-1.5 text-slate-500">{c.productoId ? <Link href={`/productos/${c.productoId}`} className="hover:underline">{c.productoNombre}</Link> : '—'}</td>
              </tr>
            ))}
            {!o.componentes.length && <tr><td colSpan={5} className="px-3 py-4 text-center text-slate-400">Sin componentes.</td></tr>}
          </tbody>
        </table>
      </section>

      {o.mermas.length > 0 && (
        <section className="bg-white rounded-lg shadow-sm mb-4 p-4">
          <h2 className="font-medium text-slate-700 mb-2">Mermas informadas</h2>
          <ul className="text-sm text-slate-600 space-y-1">
            {o.mermas.map((m) => (
              <li key={m.id}>{fechaHora.format(m.creadoEn)} · {m.usuario ?? '—'} · {m.descripcion}: {num(m.cantidad)} {m.unidad}</li>
            ))}
          </ul>
        </section>
      )}

      <ChatterRegistro modelo="orden_fabricacion" registroId={o.id} />
    </main>
  )
}
