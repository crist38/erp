import { notFound } from 'next/navigation'
import { getCurrentUser } from '@/app/actions/auth'
import { obtenerContacto } from '@/app/actions/contactos'
import { ChatterRegistro } from '@/app/components/chatter/ChatterRegistro'
import { Encabezado } from '@/app/components/ui'
import { ContactoForm } from '../ContactoForm'

export const dynamic = 'force-dynamic'

export default async function EditarContactoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [contacto, usuario] = await Promise.all([obtenerContacto(Number(id)), getCurrentUser()])
  if (!contacto) notFound()
  // El chatter de contactos lo usan ventas y bodega (los mismos que pueden editarlos)
  const conChatter = usuario && ['vendedor', 'bodega', 'administracion'].includes(usuario.rol)
  return (
    <main className={`${conChatter ? 'max-w-6xl' : 'max-w-3xl'} mx-auto p-4 sm:p-6`}>
      <Encabezado titulo={contacto.nombre} descripcion="Editar contacto" />
      <div className={conChatter ? 'grid gap-6 lg:grid-cols-[1fr_26rem] items-start' : ''}>
        <ContactoForm contacto={contacto} />
        {conChatter && <ChatterRegistro modelo="contacto" registroId={contacto.id} />}
      </div>
    </main>
  )
}
