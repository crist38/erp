'use client'

import { useState, useTransition } from 'react'
import { Check, MessageSquare, CalendarPlus, X } from 'lucide-react'
import type { Modelo } from '@/lib/db/schema/chatter'
import {
  cancelarActividad, completarActividad, programarActividad, registrarNota,
  type ActividadPendiente, type MensajeChatter,
} from '@/app/actions/chatter'
import { botonClass, Campo, inputClass } from '@/app/components/ui'
import { CLASES_VENCIMIENTO, estadoVencimiento, fechaEnDias, fechaHora, textoVencimiento } from '@/lib/chatter/fechas'
import { IconoActividad } from './IconoActividad'

type Tipo = { id: number; nombre: string; icono: string; diasPorDefecto: number }
type Usuario = { id: number; nombre: string }

/**
 * Chatter al estilo de Odoo: registrar notas, programar actividades (llamadas, reuniones,
 * visitas de medición), marcarlas hechas y ver el historial completo del registro.
 */
export function Chatter({ modelo, registroId, mensajes, actividades, tipos, usuarios, usuarioId }: {
  modelo: Modelo
  registroId: number
  mensajes: MensajeChatter[]
  actividades: ActividadPendiente[]
  tipos: Tipo[]
  usuarios: Usuario[]
  usuarioId: number
}) {
  const [modo, setModo] = useState<'nota' | 'actividad' | null>(null)
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  const ejecutar = (accion: () => Promise<void>, alTerminar?: () => void) => {
    setError(undefined)
    startTransition(async () => {
      try {
        await accion()
        alTerminar?.()
      } catch (e) {
        setError(e instanceof Error ? e.message : 'No se pudo guardar.')
      }
    })
  }

  const pestaña = (m: 'nota' | 'actividad', label: string, Icono: typeof MessageSquare) => (
    <button type="button" onClick={() => setModo(modo === m ? null : m)}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium border ${
        modo === m ? 'bg-marca text-white border-marca' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}>
      <Icono size={15} /> {label}
    </button>
  )

  return (
    <section className="bg-white rounded-lg shadow-sm p-4 space-y-4">
      <div className="flex flex-wrap gap-2">
        {pestaña('nota', 'Registrar nota', MessageSquare)}
        {pestaña('actividad', 'Programar actividad', CalendarPlus)}
      </div>

      {error && <div className="text-sm p-2 rounded bg-red-50 text-red-600">{error}</div>}

      {modo === 'nota' && (
        <FormNota pending={pending} onCancelar={() => setModo(null)}
          onGuardar={(texto) => ejecutar(() => registrarNota(modelo, registroId, texto), () => setModo(null))} />
      )}
      {modo === 'actividad' && (
        <FormActividad tipos={tipos} usuarios={usuarios} usuarioId={usuarioId} pending={pending}
          onCancelar={() => setModo(null)}
          onGuardar={(d) => ejecutar(() => programarActividad(modelo, registroId, d), () => setModo(null))} />
      )}

      {actividades.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Actividades pendientes</h3>
          <ul className="space-y-2">
            {actividades.map((a) => (
              <ActividadItem key={a.id} a={a} pending={pending}
                onHecha={(comentario) => ejecutar(() => completarActividad(a.id, comentario))}
                onCancelar={() => ejecutar(() => cancelarActividad(a.id))} />
            ))}
          </ul>
        </div>
      )}

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Historial</h3>
        <ol className="space-y-3">
          {mensajes.map((m) => <MensajeItem key={m.id} m={m} />)}
          {mensajes.length === 0 && <li className="text-sm text-slate-400">Sin movimientos.</li>}
        </ol>
      </div>
    </section>
  )
}

function FormNota({ pending, onGuardar, onCancelar }: {
  pending: boolean
  onGuardar: (texto: string) => void
  onCancelar: () => void
}) {
  const [texto, setTexto] = useState('')
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); onGuardar(texto) }}>
      <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} autoFocus required
        placeholder="Nota interna: lo que conversaste con el cliente, medidas, acuerdos..." className={inputClass} />
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={`${botonClass} !px-3 !py-1.5`}>{pending ? 'Guardando...' : 'Registrar'}</button>
        <button type="button" onClick={onCancelar} className="text-sm text-slate-600 hover:underline">Cancelar</button>
      </div>
    </form>
  )
}

function FormActividad({ tipos, usuarios, usuarioId, pending, onGuardar, onCancelar }: {
  tipos: Tipo[]
  usuarios: Usuario[]
  usuarioId: number
  pending: boolean
  onGuardar: (d: { tipoId: number; vence: string; asignadaAId: number; resumen: string; nota: string }) => void
  onCancelar: () => void
}) {
  const [tipoId, setTipoId] = useState(tipos[0]?.id ?? 0)
  const [fecha, setFecha] = useState(fechaEnDias(tipos[0]?.diasPorDefecto ?? 0))
  const [hora, setHora] = useState('')
  const [asignadaAId, setAsignadaAId] = useState(usuarioId)
  const [resumen, setResumen] = useState('')
  const [nota, setNota] = useState('')

  const cambiarTipo = (id: number) => {
    setTipoId(id)
    const t = tipos.find((x) => x.id === id)
    if (t) setFecha(fechaEnDias(t.diasPorDefecto))
  }

  return (
    <form className="space-y-3 rounded-md border border-slate-200 p-3"
      onSubmit={(e) => { e.preventDefault(); onGuardar({ tipoId, vence: hora ? `${fecha}T${hora}` : fecha, asignadaAId, resumen, nota }) }}>
      <div className="flex flex-wrap gap-1">
        {tipos.map((t) => (
          <button key={t.id} type="button" onClick={() => cambiarTipo(t.id)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs border ${
              tipoId === t.id ? 'border-marca bg-marca/10 text-marca' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
            <IconoActividad icono={t.icono} size={13} /> {t.nombre}
          </button>
        ))}
      </div>
      <div className="grid gap-3 grid-cols-2">
        <Campo label="Fecha"><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required className={inputClass} /></Campo>
        <Campo label="Hora (opcional)"><input type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={inputClass} /></Campo>
        <Campo label="Asignada a" className="col-span-2">
          <select value={asignadaAId} onChange={(e) => setAsignadaAId(Number(e.target.value))} className={inputClass}>
            {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
          </select>
        </Campo>
        <Campo label="Resumen" className="col-span-2">
          <input value={resumen} onChange={(e) => setResumen(e.target.value)} placeholder="Ej.: Confirmar medidas del living" className={inputClass} />
        </Campo>
        <Campo label="Nota" className="col-span-2">
          <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} className={inputClass} />
        </Campo>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={`${botonClass} !px-3 !py-1.5`}>{pending ? 'Guardando...' : 'Programar'}</button>
        <button type="button" onClick={onCancelar} className="text-sm text-slate-600 hover:underline">Cancelar</button>
      </div>
    </form>
  )
}

function ActividadItem({ a, pending, onHecha, onCancelar }: {
  a: ActividadPendiente
  pending: boolean
  onHecha: (comentario: string) => void
  onCancelar: () => void
}) {
  const [cerrando, setCerrando] = useState(false)
  const [comentario, setComentario] = useState('')
  const estado = estadoVencimiento(a.vence)

  return (
    <li className="text-sm rounded-md border border-slate-200 p-2.5">
      <div className="flex items-start gap-2">
        <span className={`mt-0.5 ${CLASES_VENCIMIENTO[estado]}`}><IconoActividad icono={a.tipo.icono} size={16} /></span>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className={`font-medium ${CLASES_VENCIMIENTO[estado]}`}>{textoVencimiento(a.vence)}</span>
            <span className="text-slate-700">{a.resumen || a.tipo.nombre}</span>
          </div>
          <div className="text-xs text-slate-500">{a.tipo.nombre} · para {a.asignadaA.nombre}</div>
          {a.nota && <p className="text-slate-600 mt-1 whitespace-pre-line">{a.nota}</p>}
        </div>
        {!cerrando && (
          <div className="flex shrink-0 gap-1">
            <button type="button" title="Marcar hecha" aria-label="Marcar hecha" disabled={pending} onClick={() => setCerrando(true)}
              className="p-1 rounded text-emerald-700 hover:bg-emerald-50"><Check size={16} /></button>
            <button type="button" title="Cancelar actividad" aria-label="Cancelar actividad" disabled={pending} onClick={onCancelar}
              className="p-1 rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={16} /></button>
          </div>
        )}
      </div>
      {cerrando && (
        <form className="mt-2 space-y-2" onSubmit={(e) => { e.preventDefault(); onHecha(comentario) }}>
          <textarea value={comentario} onChange={(e) => setComentario(e.target.value)} rows={2} autoFocus
            placeholder="¿Cómo resultó? (opcional)" className={inputClass} />
          <div className="flex gap-2">
            <button type="submit" disabled={pending}
              className="px-3 py-1.5 rounded-md text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60">
              Marcar hecha
            </button>
            <button type="button" onClick={() => setCerrando(false)} className="text-sm text-slate-600 hover:underline">Volver</button>
          </div>
        </form>
      )}
    </li>
  )
}

function MensajeItem({ m }: { m: MensajeChatter }) {
  return (
    <li className={`text-sm border-l-2 pl-3 ${m.tipo === 'nota' ? 'border-sky-300' : m.tipo === 'actividad' ? 'border-emerald-300' : 'border-slate-200'}`}>
      <div className="text-xs text-slate-500">
        <span className="font-medium text-slate-700">{m.autor ?? 'Sistema'}</span> · {fechaHora(m.creadoEn)}
      </div>
      {m.tipoActividad && (
        <p className="flex items-center gap-1 text-emerald-700 mt-0.5">
          <IconoActividad icono={m.tipoActividad.icono} size={13} /> {m.tipoActividad.nombre} hecha
        </p>
      )}
      {m.cuerpo && (
        <p className={`mt-0.5 whitespace-pre-line ${m.tipo === 'nota' ? 'text-slate-800 bg-sky-50 rounded px-2 py-1' : 'text-slate-700'}`}>{m.cuerpo}</p>
      )}
      {m.cambios.map((c) => (
        <p key={c.id} className="text-slate-600 mt-0.5">
          {c.etiqueta}: <span className="text-slate-400">{c.valorAnterior ?? '—'}</span> → <span className="font-medium">{c.valorNuevo ?? '—'}</span>
        </p>
      ))}
    </li>
  )
}
