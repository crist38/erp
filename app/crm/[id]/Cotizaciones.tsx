import Link from 'next/link'
import { FileText, Plus } from 'lucide-react'
import type { CrmCotizacion } from '@/lib/db/schema'
import { TIPO_COTIZACION_LABELS, type TipoCotizacion } from '@/lib/crm/cotizaciones'
import { clp } from '@/lib/formato'

// Página del cotizador para cada tipo de cotización
const RUTAS: Record<TipoCotizacion, string> = {
  termopaneles: '/cotizador', monoliticos: '/cotizador/monolitico', formas: '/cotizador/formas',
}

/**
 * Cotizaciones hechas en el cotizador (módulo /cotizador) para esta oportunidad, y botones para
 * abrir el cotizador con el cliente ya cargado. Al guardar allá, la cotización aparece aquí.
 */
export function Cotizaciones({ oportunidad, cotizaciones }: {
  oportunidad: { id: number; titulo: string; cliente: string | null; rut: string | null }
  cotizaciones: CrmCotizacion[]
}) {
  const enlace = (tipo: TipoCotizacion) => {
    const p = new URLSearchParams({ crm: String(oportunidad.id), obra: oportunidad.titulo })
    if (oportunidad.cliente) p.set('cliente', oportunidad.cliente)
    if (oportunidad.rut) p.set('rut', oportunidad.rut)
    return `${RUTAS[tipo]}?${p}`
  }

  return (
    <section className="bg-white rounded-lg shadow-sm p-4">
      <h2 className="text-sm font-semibold text-slate-600 mb-3">Cotizaciones</h2>
      {cotizaciones.length > 0 ? (
        <ul className="space-y-2 mb-3">
          {cotizaciones.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-1.5 min-w-0">
                <FileText size={14} className="text-slate-400 shrink-0" />
                {c.url
                  ? <a href={rutaInterna(c.url)} className="text-marca hover:underline truncate">{c.numero ?? c.referencia}</a>
                  : <span className="truncate">{c.numero ?? c.referencia}</span>}
                <span className="text-xs text-slate-400 truncate">{TIPO_COTIZACION_LABELS[c.tipo as keyof typeof TIPO_COTIZACION_LABELS] ?? c.tipo}</span>
              </span>
              <span className="flex items-center gap-2 shrink-0">
                {c.confirmada && <span className="px-1.5 py-0.5 rounded text-[11px] bg-emerald-50 text-emerald-700">Confirmada</span>}
                <span className="tabular-nums font-medium">{clp(c.total)}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-400 mb-3">Aún no hay cotizaciones para esta oportunidad.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(RUTAS) as TipoCotizacion[]).map((tipo) => (
          <Link key={tipo} href={enlace(tipo)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-marca/40 text-marca hover:bg-marca/5">
            <Plus size={13} /> {TIPO_COTIZACION_LABELS[tipo]}
          </Link>
        ))}
        <Link href={`/ventas/winperfil?crm=${oportunidad.id}`}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-marca/40 text-marca hover:bg-marca/5">
          <Plus size={13} /> Ventanas (WinPerfil)
        </Link>
      </div>
    </section>
  )
}

/**
 * Las cotizaciones guardadas cuando el cotizador era otra app traen su URL completa.
 * Si apuntan a una página del cotizador, se abren en el módulo /cotizador del ERP.
 */
function rutaInterna(url: string): string {
  try {
    const u = new URL(url)
    if (u.pathname.startsWith('/cotizador')) return u.pathname + u.search
    const viejas: Record<string, string> = { '/': '/cotizador', '/monolitico': '/cotizador/monolitico', '/formas': '/cotizador/formas' }
    return viejas[u.pathname] ? viejas[u.pathname] + u.search : url
  } catch {
    return url
  }
}
