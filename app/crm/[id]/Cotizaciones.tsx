import { ExternalLink, FileText, Plus } from 'lucide-react'
import type { CrmCotizacion } from '@/lib/db/schema'
import { TIPO_COTIZACION_LABELS, type TipoCotizacion } from '@/lib/crm/cotizaciones'
import { clp } from '@/lib/formato'

// Página del cotizador para cada tipo de cotización
const RUTAS: Record<TipoCotizacion, string> = { termopaneles: '/', monoliticos: '/monolitico', formas: '/formas' }

/**
 * Cotizaciones hechas en el cotizador Termopanel para esta oportunidad, y botones para
 * abrir el cotizador con el cliente ya cargado. Al guardar allá, la cotización aparece aquí.
 */
export function Cotizaciones({ oportunidad, cotizaciones }: {
  oportunidad: { id: number; titulo: string; cliente: string | null; rut: string | null }
  cotizaciones: CrmCotizacion[]
}) {
  const base = process.env.COTIZADOR_URL?.replace(/\/$/, '')
  const enlace = (tipo: TipoCotizacion) => {
    const p = new URLSearchParams({ crm: String(oportunidad.id), obra: oportunidad.titulo })
    if (oportunidad.cliente) p.set('cliente', oportunidad.cliente)
    if (oportunidad.rut) p.set('rut', oportunidad.rut)
    return `${base}${RUTAS[tipo]}?${p}`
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
                  ? <a href={c.url} target="_blank" rel="noopener noreferrer" className="text-marca hover:underline truncate">{c.numero ?? c.referencia}</a>
                  : <span className="truncate">{c.numero ?? c.referencia}</span>}
                <span className="text-xs text-slate-400 truncate">{TIPO_COTIZACION_LABELS[c.tipo as TipoCotizacion] ?? c.tipo}</span>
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
      {base ? (
        <div className="flex flex-wrap gap-2">
          {(Object.keys(RUTAS) as TipoCotizacion[]).map((tipo) => (
            <a key={tipo} href={enlace(tipo)} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-marca/40 text-marca hover:bg-marca/5">
              <Plus size={13} /> {TIPO_COTIZACION_LABELS[tipo]} <ExternalLink size={11} />
            </a>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-400">Para cotizar desde aquí, define COTIZADOR_URL en las variables de entorno del ERP.</p>
      )}
    </section>
  )
}
