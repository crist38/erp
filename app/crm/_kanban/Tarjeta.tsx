'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { FileText, MoreVertical, Star, Trophy } from 'lucide-react'
import type { Tarjeta as TarjetaDatos } from '@/app/actions/crm'
import { clp } from '@/lib/formato'
import { COLORES_ETIQUETA, TIPO_TRABAJO_LABELS } from '@/lib/crm/etiquetas'
import { CLASES_VENCIMIENTO, estadoVencimiento, textoVencimiento } from '@/lib/chatter/fechas'
import { IconoActividad } from '@/app/components/chatter/IconoActividad'

function iniciales(nombre: string) {
  return nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('')
}

export interface AccionesTarjeta {
  onPrioridad: (id: number, prioridad: number) => void
  onGanar: (id: number) => void
  onPerder: (t: TarjetaDatos) => void
}

/** Contenido visual de la tarjeta. Se usa en la columna y en la vista que sigue al cursor al arrastrar. */
export function TarjetaContenido({ t, acciones, arrastrando }: {
  t: TarjetaDatos
  acciones?: AccionesTarjeta
  arrastrando?: boolean
}) {
  const [menu, setMenu] = useState(false)
  const ganada = t.estado === 'ganada'

  return (
    <div className={`group relative bg-white rounded-md border p-3 text-sm select-none ${
      arrastrando ? 'shadow-lg rotate-1 border-marca' : 'shadow-sm border-slate-200 hover:border-slate-300'
    } ${ganada ? 'border-l-4 border-l-emerald-500' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <Link href={`/crm/${t.id}`} className="font-medium text-slate-800 hover:text-marca leading-snug"
          onClick={(e) => arrastrando && e.preventDefault()}>
          {t.titulo}
        </Link>
        {acciones && (
          <div className="relative shrink-0">
            <button type="button" aria-label="Más acciones" onClick={() => setMenu(!menu)}
              onPointerDown={(e) => e.stopPropagation()}
              className="p-0.5 rounded text-slate-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-slate-100">
              <MoreVertical size={16} />
            </button>
            {menu && (
              <div className="absolute right-0 z-20 mt-1 w-44 bg-white border border-slate-200 rounded-md shadow-lg py-1"
                onPointerDown={(e) => e.stopPropagation()} onMouseLeave={() => setMenu(false)}>
                <Link href={`/crm/${t.id}`} className="block px-3 py-1.5 hover:bg-slate-50">Abrir</Link>
                {!ganada && (
                  <button type="button" className="block w-full text-left px-3 py-1.5 hover:bg-slate-50 text-emerald-700"
                    onClick={() => { setMenu(false); acciones.onGanar(t.id) }}>Marcar ganada</button>
                )}
                <button type="button" className="block w-full text-left px-3 py-1.5 hover:bg-slate-50 text-red-600"
                  onClick={() => { setMenu(false); acciones.onPerder(t) }}>Marcar perdida</button>
              </div>
            )}
          </div>
        )}
      </div>

      {t.cliente && <div className="text-slate-500 truncate mt-0.5">{t.cliente}</div>}

      <div className="flex flex-wrap gap-1 mt-2 empty:hidden">
        {t.tipo === 'lead' && <span className="px-1.5 py-0.5 rounded text-[11px] bg-amber-50 text-amber-700">Lead</span>}
        {ganada && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] bg-emerald-50 text-emerald-700">
            <Trophy size={11} /> Ganada
          </span>
        )}
        {t.tipoTrabajo && (
          <span className="px-1.5 py-0.5 rounded text-[11px] bg-slate-100 text-slate-600">{TIPO_TRABAJO_LABELS[t.tipoTrabajo]}</span>
        )}
        {t.etiquetas.map((e) => (
          <span key={e.nombre} className={`px-1.5 py-0.5 rounded text-[11px] ${COLORES_ETIQUETA[e.color % COLORES_ETIQUETA.length]}`}>
            {e.nombre}
          </span>
        ))}
      </div>

      <div className="flex items-center justify-between mt-2">
        <div className="flex items-center" onPointerDown={(e) => e.stopPropagation()}>
          {[1, 2, 3].map((n) => (
            <button key={n} type="button" aria-label={`Prioridad ${n}`} disabled={!acciones}
              onClick={() => acciones?.onPrioridad(t.id, t.prioridad === n ? n - 1 : n)}
              className="p-0.5 text-slate-300 hover:text-amber-400 disabled:hover:text-slate-300">
              <Star size={14} className={n <= t.prioridad ? 'fill-amber-400 text-amber-400' : ''} />
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {t.proximaActividad && (
            <span title={`${t.proximaActividad.texto} · ${textoVencimiento(t.proximaActividad.vence)}`}
              className={CLASES_VENCIMIENTO[estadoVencimiento(t.proximaActividad.vence)]}>
              <IconoActividad icono={t.proximaActividad.icono} size={14} />
            </span>
          )}
          {t.cotizaciones > 0 && (
            <span title={`${t.cotizaciones} cotización(es) en el cotizador`} className="inline-flex items-center gap-0.5 text-xs text-slate-500">
              <FileText size={13} />{t.cotizaciones}
            </span>
          )}
          {t.ingreso > 0 && <span className="text-slate-700 font-medium tabular-nums">{clp(t.ingreso)}</span>}
          {t.vendedor && (
            <span title={t.vendedor.nombre}
              className="w-6 h-6 rounded-full bg-marca/15 text-marca text-[10px] font-semibold flex items-center justify-center">
              {iniciales(t.vendedor.nombre)}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

/** Tarjeta que se puede arrastrar dentro de su columna o a otra. */
export function TarjetaOrdenable({ t, acciones }: { t: TarjetaDatos; acciones: AccionesTarjeta }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: `op-${t.id}` })
  return (
    <div ref={setNodeRef} {...attributes} {...listeners}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`touch-manipulation ${isDragging ? 'opacity-40' : ''}`}>
      <TarjetaContenido t={t} acciones={acciones} />
    </div>
  )
}
