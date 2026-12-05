import { notFound } from 'next/navigation'
import { getCurrentUser } from '@/app/actions/auth'
import { cotizacionesOportunidad, obtenerOportunidad, opcionesCrm } from '@/app/actions/crm'
import { ChatterRegistro } from '@/app/components/chatter/ChatterRegistro'
import { OportunidadForm } from '../OportunidadForm'
import { AccionesEstado } from './AccionesEstado'
import { Cotizaciones } from './Cotizaciones'

export const dynamic = 'force-dynamic'

export default async function OportunidadPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id)
  if (!Number.isInteger(id)) notFound()
  const [oportunidad, cotizaciones, { etapas, vendedores, motivos }, usuario] = await Promise.all([
    obtenerOportunidad(id), cotizacionesOportunidad(id), opcionesCrm(), getCurrentUser(),
  ])
  if (!oportunidad) notFound()

  return (
    <main className="max-w-6xl mx-auto p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="text-xl font-semibold text-slate-800">{oportunidad.titulo}</h1>
        <AccionesEstado id={id} titulo={oportunidad.titulo} estado={oportunidad.estado} motivos={motivos} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_26rem] items-start">
        <OportunidadForm oportunidad={oportunidad} contactoNombre={oportunidad.contactoNombre}
          etapas={etapas} vendedores={vendedores} usuarioId={usuario!.uid} />

        <div className="space-y-4">
        <Cotizaciones cotizaciones={cotizaciones} oportunidad={{
          id, titulo: oportunidad.titulo,
          cliente: oportunidad.contactoNombre ?? oportunidad.empresaNombre ?? oportunidad.nombreContacto,
          rut: oportunidad.contactoRut,
        }} />

        <ChatterRegistro modelo="oportunidad" registroId={id} />
        </div>
      </div>
    </main>
  )
}
