import Link from 'next/link'
import { Calculator, FileUp } from 'lucide-react'
import { listarVentasErp } from '@/app/actions/ventas/ventas'
import { Encabezado, inputClass } from '@/app/components/ui'
import { ESTADO_VENTA_CLASES, ESTADO_VENTA_LABELS, TIPO_VENTA_LABELS } from '@/lib/ventas/estados'
import { ventasPropias } from '@/lib/ventas/modo'
import { clp } from '@/lib/formato'
import type { EstadoVenta, TipoVenta } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

const fecha = new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeZone: 'America/Santiago' })

const FILTROS_ESTADO = [
  { valor: '', label: 'Todas' },
  { valor: 'cotizaciones', label: 'Cotizaciones' },
  { valor: 'abiertas', label: 'Por entregar' },
  { valor: 'entregada', label: 'Entregadas' },
  { valor: 'cancelada', label: 'Canceladas' },
]

export default async function VentasPage({ searchParams }: {
  searchParams: Promise<{ q?: string; tipo?: string; estado?: string; pagina?: string }>
}) {
  const { q = '', tipo = '', estado = '', pagina = '0' } = await searchParams
  const p = Math.max(0, Number(pagina) || 0)
  const { filas, total, porPagina } = await listarVentasErp({ q, tipo, estado, pagina: p })
  const url = (cambios: Record<string, string>) => {
    const params = new URLSearchParams({ q, tipo, estado, ...cambios })
    for (const [k, val] of [...params]) if (!val || (k === 'pagina' && val === '0')) params.delete(k)
    return params.size ? `/ventas?${params}` : '/ventas'
  }

  return (
    <main className="max-w-screen-2xl mx-auto p-4 sm:p-6">
      <Encabezado titulo="Ventas" descripcion="Cotizaciones y ventas guardadas en el ERP, del cotizador y de ventanas de WinPerfil." />

      {!ventasPropias() && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          El cotizador todavía guarda en Odoo (MODO_VENTAS no es <code>propio</code>). Aquí solo aparecen las ventas de ventanas cargadas desde WinPerfil.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Link href="/ventas/winperfil" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm bg-marca text-white hover:bg-marca-oscuro">
          <FileUp size={15} /> Ventanas desde WinPerfil
        </Link>
        <Link href="/cotizador" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm border border-slate-200 bg-white text-slate-700 hover:border-marca hover:text-marca">
          <Calculator size={15} /> Cotizador de termopaneles
        </Link>
      </div>

      <div className="flex flex-wrap gap-2 mb-4 items-center">
        <div className="flex flex-wrap gap-1">
          {FILTROS_ESTADO.map((f) => (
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
            {(Object.keys(TIPO_VENTA_LABELS) as TipoVenta[]).map((t) => <option key={t} value={t}>{TIPO_VENTA_LABELS[t]}</option>)}
          </select>
          <input name="q" defaultValue={q} placeholder="Número, cliente, obra, folio o presupuesto..." className={`${inputClass} flex-1 min-w-[12rem]`} />
          <button className="px-3 py-2 rounded-md text-sm border border-slate-300 bg-white hover:bg-slate-50">Buscar</button>
        </form>
      </div>

      <div className="bg-white rounded-lg shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600 text-left">
            <tr>
              <th className="px-3 py-2 font-medium">Número</th>
              <th className="px-3 py-2 font-medium">Fecha</th>
              <th className="px-3 py-2 font-medium">Cliente</th>
              <th className="px-3 py-2 font-medium">Tipo</th>
              <th className="px-3 py-2 font-medium">Vendedor</th>
              <th className="px-3 py-2 font-medium">Estado</th>
              <th className="px-3 py-2 font-medium text-right">Total con IVA</th>
              <th className="px-3 py-2 font-medium text-right">Saldo</th>
              <th className="px-3 py-2 font-medium">Factura</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const saldo = Number(f.total) - Number(f.abonado)
              return (
                <tr key={f.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-3 py-2"><Link href={`/ventas/${f.id}`} className="text-marca font-medium hover:underline">{f.numero}</Link></td>
                  <td className="px-3 py-2 text-slate-500 tabular-nums">{fecha.format(f.creadoEn)}</td>
                  <td className="px-3 py-2">
                    <div>{f.cliente}</div>
                    {f.obra && <div className="text-xs text-slate-400 truncate max-w-xs">{f.obra}</div>}
                  </td>
                  <td className="px-3 py-2 text-slate-600">{TIPO_VENTA_LABELS[f.tipo]}</td>
                  <td className="px-3 py-2 text-slate-600">{f.vendedor ?? '—'}</td>
                  <td className="px-3 py-2">
                    <span className={`px-2 py-0.5 rounded text-xs ${ESTADO_VENTA_CLASES[f.estado as EstadoVenta]}`}>{ESTADO_VENTA_LABELS[f.estado as EstadoVenta]}</span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{clp(f.total)}</td>
                  <td className={`px-3 py-2 text-right tabular-nums ${saldo > 0 && f.estado !== 'cancelada' ? 'text-slate-700' : 'text-slate-400'}`}>{clp(saldo)}</td>
                  <td className="px-3 py-2 text-slate-600">{f.folioFactura ? `N° ${f.folioFactura}` : ''}</td>
                </tr>
              )
            })}
            {!filas.length && (
              <tr><td colSpan={9} className="px-3 py-8 text-center text-slate-400">No hay ventas con estos filtros.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {total > porPagina && (
        <div className="flex items-center justify-between mt-3 text-sm text-slate-500">
          <span>{p * porPagina + 1}–{Math.min(total, (p + 1) * porPagina)} de {total}</span>
          <div className="flex gap-2">
            {p > 0 && <Link href={url({ pagina: String(p - 1) })} className="px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50">Anterior</Link>}
            {(p + 1) * porPagina < total && <Link href={url({ pagina: String(p + 1) })} className="px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50">Siguiente</Link>}
          </div>
        </div>
      )}
    </main>
  )
}
