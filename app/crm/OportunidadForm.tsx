'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { guardarOportunidad, type FormState } from '@/app/actions/crm'
import type { CrmOportunidad } from '@/lib/db/schema'
import { enviarSinBorrar } from '@/app/components/enviarSinBorrar'
import { SelectorCliente } from '@/app/components/SelectorCliente'
import { botonClass, Campo, inputClass } from '@/app/components/ui'
import { ORIGEN_LABELS, TIPO_TRABAJO_LABELS } from '@/lib/crm/etiquetas'

type Opcion = { id: number; nombre: string }

export function OportunidadForm({ oportunidad, contactoNombre, etapas, vendedores, usuarioId }: {
  oportunidad?: CrmOportunidad
  contactoNombre?: string | null
  etapas: Opcion[]
  vendedores: Opcion[]
  usuarioId: number
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(guardarOportunidad, {})
  const o = oportunidad
  const fecha = o?.fechaCierre ? new Date(o.fechaCierre).toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' }) : ''

  return (
    <form onSubmit={enviarSinBorrar(action)} className="bg-white rounded-lg shadow-sm p-5 space-y-5">
      {o && <input type="hidden" name="id" value={o.id} />}
      {state.error && <div className="text-sm p-3 rounded bg-red-50 text-red-600">{state.error}</div>}

      <Campo label="Título *">
        <input name="titulo" required defaultValue={o?.titulo} placeholder="Ej.: Ventanas PVC edificio Las Palmas"
          className={`${inputClass} text-base font-medium`} />
      </Campo>

      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Cliente registrado">
          <SelectorCliente nombreCampo="clienteTexto"
            inicial={o?.contactoId ? { contactoId: o.contactoId, texto: contactoNombre ?? '' } : undefined} />
        </Campo>
        <Campo label="Etapa *">
          <select name="etapaId" defaultValue={o?.etapaId ?? etapas[0]?.id} className={inputClass}>
            {etapas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          </select>
        </Campo>
        <Campo label="Ingreso esperado ($)">
          <input name="ingresoEsperado" inputMode="numeric" defaultValue={o ? Number(o.ingresoEsperado) : ''} className={inputClass} />
        </Campo>
        <Campo label="Probabilidad (%)">
          <input name="probabilidad" type="number" min={0} max={100} defaultValue={o?.probabilidad ?? 10} className={inputClass} />
        </Campo>
        <Campo label="Vendedor">
          <select name="vendedorId" defaultValue={o ? o.vendedorId ?? '' : usuarioId} className={inputClass}>
            <option value="">Sin asignar</option>
            {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nombre}</option>)}
          </select>
        </Campo>
        <Campo label="Cierre estimado">
          <input name="fechaCierre" type="date" defaultValue={fecha} className={inputClass} />
        </Campo>
        <Campo label="Tipo de trabajo">
          <select name="tipoTrabajo" defaultValue={o?.tipoTrabajo ?? ''} className={inputClass}>
            <option value="">—</option>
            {Object.entries(TIPO_TRABAJO_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Campo>
        <Campo label="Origen">
          <select name="origen" defaultValue={o?.origen ?? ''} className={inputClass}>
            <option value="">—</option>
            {Object.entries(ORIGEN_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Campo>
        <Campo label="Prioridad">
          <select name="prioridad" defaultValue={o?.prioridad ?? 0} className={inputClass}>
            <option value={0}>Normal</option>
            <option value={1}>★ Baja</option>
            <option value={2}>★★ Alta</option>
            <option value={3}>★★★ Muy alta</option>
          </select>
        </Campo>
      </div>

      <fieldset className="border-t border-slate-100 pt-4">
        <legend className="text-sm font-semibold text-slate-600 pr-2">Datos del interesado (si aún no es cliente)</legend>
        <div className="grid gap-4 sm:grid-cols-2 mt-2">
          <Campo label="Nombre de contacto"><input name="nombreContacto" defaultValue={o?.nombreContacto ?? ''} className={inputClass} /></Campo>
          <Campo label="Empresa"><input name="empresaNombre" defaultValue={o?.empresaNombre ?? ''} className={inputClass} /></Campo>
          <Campo label="Email"><input name="email" type="email" defaultValue={o?.email ?? ''} className={inputClass} /></Campo>
          <Campo label="Teléfono"><input name="telefono" defaultValue={o?.telefono ?? ''} className={inputClass} /></Campo>
          <Campo label="Comuna"><input name="comuna" defaultValue={o?.comuna ?? ''} className={inputClass} /></Campo>
        </div>
      </fieldset>

      <Campo label="Descripción">
        <textarea name="descripcion" rows={4} defaultValue={o?.descripcion ?? ''}
          placeholder="Medidas, cantidad de ventanas, tipo de vidrio, dirección de la obra..." className={inputClass} />
      </Campo>

      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={botonClass}>{pending ? 'Guardando...' : 'Guardar'}</button>
        <Link href="/crm" className="text-sm text-slate-600 hover:underline">Volver al tablero</Link>
      </div>
    </form>
  )
}
