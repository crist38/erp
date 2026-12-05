import { getCurrentUser } from '@/app/actions/auth'
import { opcionesCrm } from '@/app/actions/crm'
import { Encabezado } from '@/app/components/ui'
import { OportunidadForm } from '../OportunidadForm'

export const dynamic = 'force-dynamic'

export default async function NuevaOportunidadPage() {
  const [{ etapas, vendedores }, usuario] = await Promise.all([opcionesCrm(), getCurrentUser()])
  return (
    <main className="max-w-3xl mx-auto p-4 sm:p-6">
      <Encabezado titulo="Nueva oportunidad" />
      <OportunidadForm etapas={etapas} vendedores={vendedores} usuarioId={usuario!.uid} />
    </main>
  )
}
