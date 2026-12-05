'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, closestCorners,
  useSensor, useSensors, type DragEndEvent, type DragOverEvent, type DragStartEvent, type UniqueIdentifier,
} from '@dnd-kit/core'
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import {
  cambiarPrioridad, marcarGanada, marcarPerdida, moverOportunidad, type EtapaTablero, type Tarjeta,
} from '@/app/actions/crm'
import { Columna } from './Columna'
import { TarjetaContenido, type AccionesTarjeta } from './Tarjeta'
import { DialogoPerdida } from './DialogoPerdida'

type Columnas = Record<number, Tarjeta[]>

function agrupar(etapas: EtapaTablero[], tarjetas: Tarjeta[]): Columnas {
  const cols: Columnas = Object.fromEntries(etapas.map((e) => [e.id, []]))
  for (const t of tarjetas) cols[t.etapaId]?.push(t)
  return cols
}

const idTarjeta = (id: UniqueIdentifier) => Number(String(id).replace('op-', ''))

/**
 * Tablero Kanban del CRM. El movimiento se ve al instante y la acción del servidor
 * guarda etapa y posición por detrás; si falla, la tarjeta vuelve a su lugar.
 */
export function Tablero({ etapas, tarjetas, motivos }: {
  etapas: EtapaTablero[]
  tarjetas: Tarjeta[]
  motivos: { id: number; nombre: string }[]
}) {
  const [columnas, setColumnas] = useState<Columnas>(() => agrupar(etapas, tarjetas))
  const [activa, setActiva] = useState<Tarjeta | null>(null)
  const [perdiendo, setPerdiendo] = useState<Tarjeta | null>(null)
  const [error, setError] = useState<string>()
  const [, startTransition] = useTransition()
  const antesDeArrastrar = useRef<Columnas | null>(null)

  // Cuando el servidor manda datos nuevos (después de guardar), se sincroniza el tablero
  useEffect(() => {
    if (!antesDeArrastrar.current) setColumnas(agrupar(etapas, tarjetas))
  }, [etapas, tarjetas])

  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const columnaDe = (id: UniqueIdentifier, cols: Columnas = columnas): number | undefined => {
    const s = String(id)
    if (s.startsWith('col-')) return Number(s.slice(4))
    const n = idTarjeta(id)
    const encontrada = Object.entries(cols).find(([, lista]) => lista.some((t) => t.id === n))
    return encontrada ? Number(encontrada[0]) : undefined
  }

  const ejecutar = (accion: () => Promise<unknown>, alFallar?: () => void) => {
    setError(undefined)
    startTransition(async () => {
      try {
        await accion()
      } catch (e) {
        alFallar?.()
        setError(e instanceof Error ? e.message : 'No se pudo guardar el cambio.')
      }
    })
  }

  const alIniciar = ({ active }: DragStartEvent) => {
    antesDeArrastrar.current = columnas
    const col = columnaDe(active.id)
    setActiva(col !== undefined ? columnas[col].find((t) => t.id === idTarjeta(active.id)) ?? null : null)
  }

  // Al pasar sobre otra columna, la tarjeta se mueve ahí para mostrar dónde caerá
  const alPasar = ({ active, over }: DragOverEvent) => {
    if (!over) return
    setColumnas((cols) => {
      const desde = columnaDe(active.id, cols)
      const hacia = columnaDe(over.id, cols)
      if (desde === undefined || hacia === undefined || desde === hacia) return cols
      const tarjeta = cols[desde].find((t) => t.id === idTarjeta(active.id))!
      const destino = cols[hacia]
      const indiceSobre = String(over.id).startsWith('col-') ? destino.length : destino.findIndex((t) => t.id === idTarjeta(over.id))
      const indice = indiceSobre < 0 ? destino.length : indiceSobre
      return {
        ...cols,
        [desde]: cols[desde].filter((t) => t.id !== tarjeta.id),
        [hacia]: [...destino.slice(0, indice), { ...tarjeta, etapaId: hacia }, ...destino.slice(indice)],
      }
    })
  }

  const alSoltar = ({ active, over }: DragEndEvent) => {
    const previo = antesDeArrastrar.current
    antesDeArrastrar.current = null
    setActiva(null)
    const col = columnaDe(active.id)
    if (!over || col === undefined || !previo) {
      if (previo) setColumnas(previo)
      return
    }

    let lista = columnas[col]
    const desde = lista.findIndex((t) => t.id === idTarjeta(active.id))
    const hacia = String(over.id).startsWith('col-') ? desde : lista.findIndex((t) => t.id === idTarjeta(over.id))
    if (hacia >= 0 && hacia !== desde) lista = arrayMove(lista, desde, hacia)

    const pos = lista.findIndex((t) => t.id === idTarjeta(active.id))
    const etapa = etapas.find((e) => e.id === col)!
    const original = Object.values(previo).flat().find((t) => t.id === idTarjeta(active.id))!
    const mismaPosicion = original.etapaId === col
      && previo[col].findIndex((t) => t.id === original.id) === pos
    // Estado que verá la persona mientras se guarda
    const estado = etapa.esGanada ? 'ganada' : original.estado === 'ganada' && original.etapaId !== col ? 'abierta' : original.estado
    lista = lista.map((t, i) => (i === pos ? { ...t, estado } : t))
    setColumnas({ ...columnas, [col]: lista })
    if (mismaPosicion) return

    ejecutar(
      () => moverOportunidad(original.id, col, lista[pos - 1]?.id ?? null, lista[pos + 1]?.id ?? null),
      () => setColumnas(previo),
    )
  }

  const alCancelar = () => {
    if (antesDeArrastrar.current) setColumnas(antesDeArrastrar.current)
    antesDeArrastrar.current = null
    setActiva(null)
  }

  const reemplazar = (id: number, cambio: (t: Tarjeta) => Tarjeta | null) => {
    setColumnas((cols) => Object.fromEntries(Object.entries(cols).map(([k, lista]) => [
      k, lista.flatMap((t) => (t.id === id ? (cambio(t) ? [cambio(t)!] : []) : [t])),
    ])))
  }

  const acciones: AccionesTarjeta = {
    onPrioridad: (id, prioridad) => {
      const previo = columnas
      reemplazar(id, (t) => ({ ...t, prioridad }))
      ejecutar(() => cambiarPrioridad(id, prioridad), () => setColumnas(previo))
    },
    onGanar: (id) => ejecutar(() => marcarGanada(id)),
    onPerder: (t) => setPerdiendo(t),
  }

  const total = Object.values(columnas).flat().reduce((s, t) => s + (t.estado === 'abierta' ? t.ingreso : 0), 0)

  return (
    <>
      {error && (
        <div className="mb-3 text-sm p-3 rounded bg-red-50 text-red-600 flex justify-between gap-3">
          <span>{error}</span>
          <button type="button" className="underline" onClick={() => setError(undefined)}>Cerrar</button>
        </div>
      )}
      <p className="sr-only" aria-live="polite">Pipeline abierto: {total} pesos</p>

      <DndContext sensors={sensores} collisionDetection={closestCorners}
        onDragStart={alIniciar} onDragOver={alPasar} onDragEnd={alSoltar} onDragCancel={alCancelar}
        accessibility={{
          screenReaderInstructions: {
            draggable: 'Para mover una tarjeta, presiona espacio. Usa las flechas para moverla y espacio para soltarla, o Escape para cancelar.',
          },
        }}>
        <div className="flex gap-3 overflow-x-auto pb-4 items-start">
          {etapas.map((e) => (
            <Columna key={e.id} etapa={e} tarjetas={columnas[e.id] ?? []} acciones={acciones} />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {activa && <div className="w-[17rem]"><TarjetaContenido t={activa} arrastrando /></div>}
        </DragOverlay>
      </DndContext>

      {perdiendo && (
        <DialogoPerdida tarjeta={perdiendo} motivos={motivos} onCerrar={() => setPerdiendo(null)}
          onConfirmar={(motivoId, comentario) => {
            const previo = columnas
            const id = perdiendo.id
            setPerdiendo(null)
            reemplazar(id, () => null)
            ejecutar(() => marcarPerdida(id, motivoId, comentario), () => setColumnas(previo))
          }} />
      )}
    </>
  )
}
