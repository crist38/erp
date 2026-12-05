import Link from 'next/link'
import { Hammer } from 'lucide-react'
import { listarOfs } from '@/app/actions/fabricacion'
import { getCurrentUser } from '@/app/actions/auth'
import { Encabezado, inputClass } from '@/app/components/ui'
import { ESTADO_OF_CLASES, ESTADO_OF_LABELS, TIPO_OF_LABELS, partesDescripcion } from '@/lib/fabricacion/estados'
import { modoFabricacion } from '@/lib/ventas/modo'
import type { TipoOf } from '@/lib/db/schema'
import Pestanas from './_Pestanas'

export const dynamic = 'force-dynamic'

const fecha = new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeZone: 'America/Santiago' })

const FILTROS = [
  { valor: '', label: 'Abiertas' },
  { valor: 'terminada', label: 'Terminadas' },
  { valor: 'cancelada', label: 'Canceladas' },
]

export default async function FabricacionPage({ searchParams }: {
  searchParams: Promise<{ q?: string; tipo?: string; estado?: string; pagina?: string }>
}) {
  const { q = '', tipo = '', estado = '', pagina = '0' } = await searchParams
  const p = Math.max(0, Number(pagina) || 0)
  const [{ filas, total, porPagina }, user] = await Promise.all([listarOfs({ q, tipo, estado, pagina: p }), getCurrentUser()])
  const url = (cambios: Record<string, string>) => {
    const params = new URLSearchParams({ q, tipo, estado, ...cambios })
    for (const [k, val] of [...params]) if (!val || (k === 'pagina' && val === '0')) params.delete(k)
    return params.size ? `/fabricacion?${params}` : '/fabricacion'
  }

  return (
    <main className="max-w-screen-2xl mx-auto p-4 sm:p-6">
      <Encabezado titulo="Fabricación" descripcion="Órdenes de fabricación del ERP y su avance por taller." />
      <Pestanas activa="ordenes" admin={user?.rol === 'administracion'} />

      {modoFabricacion() !== 'propio' && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          Las órdenes de fabricación todavía se crean en Odoo (MODO_FABRICACION no es <code>propio</code>). Aquí aparecen solo las creadas en el ERP.
        </p>
      )}

      <div className="flex flex-wrap gap-2 mb-4 items-center">
        <div className="flex flex-wrap gap-1">
          {FILTROS.map((f) => (
            <Link key={f.valor} href={url({ estado: f.valor, pagina: '0' })}
              className={`px-3 py-1.5 rounded-md text-sm ${estado === f.valor ? 'bg-marca text-white' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'}`}>
              {f.label}
            </Link>
          ))}
        </div>
        <form className="flex flex-wrap gap-2 flex-1 min-w-[16rem]">
          {estado && <input type="hidden" name="estado" value={estado} />}
          <select name="tipo" defaultValue={tipo} className={`${inputClass} !w-auto`}>
            <option value="">Todos los tipos</option>
            {(Object.keys(TIPO_OF_LABELS) as TipoOf[]).map((t) => <option key={t} value={t}>{TIPO_OF_LABELS[t]}</option>)}
          </select>
          <input name="q" defaultValue={q} placeholder="OF, venta, cliente o medida..." className={`${inputClass} flex-1 min-w-[12rem]`} />
          <button className="px-3 py-2 rounded-md text-sm border border-slate-300 bg-white hover:bg-slate-50">Buscar</button>
        </form>
      </div>

      <div className="bg-white rounded-lg shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600 text-left">
            <tr>
              <th className="px-3 py-2 font-medium">Orden</th>
              <th className="px-3 py-2 font-medium">Fecha</th>
              <th className="px-3 py-2 font-medium">Venta</th>
              <th className="px-3 py-2 font-medium">Producto</th>
              <th className="px-3 py-2 font-medium text-right">Cant.</th>
              <th className="px-3 py-2 font-medium">Avance</th>
              <th className="px-3 py-2 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const d = partesDescripcion(f.descripcion)
              return (
                <tr key={f.id} className="border-t border-slate-100 hover:bg-slate-50 align-top">
                  <td className="px-3 py-2"><Link href={`/fabricacion/${f.id}`} className="text-marca font-medium hover:underline">{f.numero}</Link></td>
                  <td className="px-3 py-2 text-slate-500 tabular-nums">{fecha.format(f.creadoEn)}</td>
                  <td className="px-3 py-2">
                    {f.ventaId ? <Link href={`/ventas/${f.ventaId}`} className="hover:underline">{f.ventaNumero}</Link> : '—'}
                    {f.cliente && <div className="text-xs text-slate-400">{f.cliente}</div>}
                  </td>
                  <td className="px-3 py-2">
                    <div><span className="text-xs text-slate-400 mr-1">{TIPO_OF_LABELS[f.tipo]}</span>{d.titulo}</div>
                    {d.detalle && <div className="text-xs text-slate-500 max-w-xl">{d.detalle}</div>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{Number(f.cantidad)}</td>
                  <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                    {f.hechas}/{f.totalOts}
                    {f.tallerActual && <div className="text-xs text-slate-400">{f.tallerActual}</div>}
                  </td>
                  <td className="px-3 py-2">
                    <span className={`px-2 py-0.5 rounded text-xs ${ESTADO_OF_CLASES[f.estado]}`}>{ESTADO_OF_LABELS[f.estado]}</span>
                  </td>
                </tr>
              )
            })}
            {!filas.length && (
              <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                <Hammer className="mx-auto mb-2 text-slate-300" />No hay órdenes con estos filtros.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      {total > porPagina && (
        <div className="flex items-center justify-between mt-3 text-sm text-slate-500">
          <span>{p * porPagina + 1}–{Math.min(total, (p + 1) * porPagina)} de {total}</span>
          <div className="flex gap-2">
            {p > 0 && <Link href={url({ pagina: String(p - 1) })} className="px-3 py-1 rounded border border-slate-200 bg-white">Anterior</Link>}
            {(p + 1) * porPagina < total && <Link href={url({ pagina: String(p + 1) })} className="px-3 py-1 rounded border border-slate-200 bg-white">Siguiente</Link>}
          </div>
        </div>
      )}
    </main>
  )
}
