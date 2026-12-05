import { notFound } from 'next/navigation'
import { getCurrentUser } from '@/app/actions/auth'
import { cotizacionesOportunidad, historialOportunidad, obtenerOportunidad, opcionesCrm } from '@/app/actions/crm'
import { OportunidadForm } from '../OportunidadForm'
import { AccionesEstado } from './AccionesEstado'
import { Cotizaciones } from './Cotizaciones'

export const dynamic = 'force-dynamic'

const fechaHora = (d: Date) => d.toLocaleString('es-CL', {
  timeZone: 'America/Santiago', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
})

export default async function OportunidadPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id)
  if (!Number.isInteger(id)) notFound()
  const [oportunidad, historial, cotizaciones, { etapas, vendedores, motivos }, usuario] = await Promise.all([
    obtenerOportunidad(id), historialOportunidad(id), cotizacionesOportunidad(id), opcionesCrm(), getCurrentUser(),
  ])
  if (!oportunidad) notFound()

  return (
    <main className="max-w-6xl mx-auto p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="text-xl font-semibold text-slate-800">{oportunidad.titulo}</h1>
        <AccionesEstado id={id} titulo={oportunidad.titulo} estado={oportunidad.estado} motivos={motivos} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] items-start">
        <OportunidadForm oportunidad={oportunidad} contactoNombre={oportunidad.contactoNombre}
          etapas={etapas} vendedores={vendedores} usuarioId={usuario!.uid} />

        <div className="space-y-4">
        <Cotizaciones cotizaciones={cotizaciones} oportunidad={{
          id, titulo: oportunidad.titulo,
          cliente: oportunidad.contactoNombre ?? oportunidad.empresaNombre ?? oportunidad.nombreContacto,
          rut: oportunidad.contactoRut,
        }} />

        {/* Historial básico; el Chatter completo (notas, actividades, adjuntos) llega en el siguiente módulo */}
        <aside className="bg-white rounded-lg shadow-sm p-4">
          <h2 className="text-sm font-semibold text-slate-600 mb-3">Historial</h2>
          <ol className="space-y-3">
            {historial.map((m) => (
              <li key={m.id} className="text-sm border-l-2 border-slate-200 pl-3">
                <div className="text-xs text-slate-500">
                  <span className="font-medium text-slate-700">{m.autor ?? 'Sistema'}</span> · {fechaHora(m.creadoEn)}
                </div>
                {m.cuerpo && <p className="text-slate-700 mt-0.5 whitespace-pre-line">{m.cuerpo}</p>}
                {m.cambios.map((c) => (
                  <p key={c.id} className="text-slate-600 mt-0.5">
                    {c.etiqueta}: <span className="text-slate-400">{c.valorAnterior ?? '—'}</span> → <span className="font-medium">{c.valorNuevo ?? '—'}</span>
                  </p>
                ))}
              </li>
            ))}
            {historial.length === 0 && <li className="text-sm text-slate-400">Sin movimientos.</li>}
          </ol>
        </aside>
        </div>
      </div>
    </main>
  )
}
