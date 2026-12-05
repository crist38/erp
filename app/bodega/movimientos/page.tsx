import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { listarBodegas, listarMovimientos } from '@/app/actions/bodega'
import { Encabezado, inputClass } from '@/app/components/ui'
import { TIPO_MOVIMIENTO_LABELS } from '@/lib/bodega/stock'
import { cantidad } from '@/lib/bodega/formato'
import { tipoMovimientoEnum, type TipoMovimiento } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

const fecha = new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Santiago' })

export default async function MovimientosPage({ searchParams }: {
  searchParams: Promise<{ producto?: string; bodega?: string; tipo?: string }>
}) {
  const sp = await searchParams
  const productoId = Number(sp.producto) || undefined
  const bodegaId = Number(sp.bodega) || undefined
  const tipo = (tipoMovimientoEnum.enumValues as readonly string[]).includes(sp.tipo ?? '') ? sp.tipo as TipoMovimiento : undefined
  const [bodegas, movs] = await Promise.all([listarBodegas(), listarMovimientos({ productoId, bodegaId, tipo })])
  const producto = productoId ? movs[0]?.producto : null

  return (
    <main className="max-w-screen-xl mx-auto p-4 sm:p-6">
      <Link href="/bodega" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-marca mb-2"><ArrowLeft size={14} /> Bodega</Link>
      <Encabezado titulo={producto ? `Movimientos de ${producto}` : 'Movimientos de bodega'}
        descripcion="Los últimos 300 movimientos, del más nuevo al más antiguo." />

      <form className="flex flex-wrap gap-2 mb-4">
        {productoId && <input type="hidden" name="producto" value={productoId} />}
        <select name="bodega" defaultValue={bodegaId ?? ''} className={`${inputClass} !w-auto`}>
          <option value="">Todas las bodegas</option>
          {bodegas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
        </select>
        <select name="tipo" defaultValue={tipo ?? ''} className={`${inputClass} !w-auto`}>
          <option value="">Todos los tipos</option>
          {tipoMovimientoEnum.enumValues.map((t) => <option key={t} value={t}>{TIPO_MOVIMIENTO_LABELS[t]}</option>)}
        </select>
        <button className="px-3 py-2 rounded-md text-sm border border-slate-300 bg-white hover:bg-slate-50">Filtrar</button>
        {productoId && <Link href="/bodega/movimientos" className="px-3 py-2 text-sm text-slate-600 hover:underline">Ver todos los productos</Link>}
      </form>

      <div className="bg-white rounded-lg shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600 text-left">
            <tr>
              <th className="px-3 py-2 font-medium">Fecha</th>
              <th className="px-3 py-2 font-medium">Tipo</th>
              <th className="px-3 py-2 font-medium">Producto</th>
              <th className="px-3 py-2 font-medium text-right">Cantidad</th>
              <th className="px-3 py-2 font-medium">Desde</th>
              <th className="px-3 py-2 font-medium">Hacia</th>
              <th className="px-3 py-2 font-medium">Documento</th>
              <th className="px-3 py-2 font-medium">Usuario</th>
            </tr>
          </thead>
          <tbody>
            {movs.map((m) => (
              <tr key={m.id} className="border-t border-slate-100 align-top">
                <td className="px-3 py-1.5 whitespace-nowrap text-slate-500">{fecha.format(m.fecha)}</td>
                <td className="px-3 py-1.5 whitespace-nowrap">{TIPO_MOVIMIENTO_LABELS[m.tipo]}</td>
                <td className="px-3 py-1.5">
                  <Link href={`/bodega/movimientos?producto=${m.productoId}`} className="text-marca hover:underline">{m.producto}</Link>
                  {m.notas && <div className="text-xs text-slate-500">{m.notas}</div>}
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{cantidad(m.cantidad)} <span className="text-slate-400">{m.unidad}</span></td>
                <td className="px-3 py-1.5 text-slate-600">{m.desde ?? <span className="text-slate-400">Fuera</span>}</td>
                <td className="px-3 py-1.5 text-slate-600">{m.hacia ?? <span className="text-slate-400">Fuera</span>}</td>
                <td className="px-3 py-1.5 text-slate-600">{m.documento ?? '—'}</td>
                <td className="px-3 py-1.5 text-slate-500">{m.usuario ?? '—'}</td>
              </tr>
            ))}
            {movs.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">No hay movimientos.</td></tr>}
          </tbody>
        </table>
      </div>
    </main>
  )
}
