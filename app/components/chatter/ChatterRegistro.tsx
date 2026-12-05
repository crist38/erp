import { getCurrentUser } from '@/app/actions/auth'
import { obtenerChatter, opcionesActividad } from '@/app/actions/chatter'
import type { Modelo } from '@/lib/db/schema'
import { Chatter } from './Chatter'

/** Carga el chatter de un registro en el servidor y lo muestra. */
export async function ChatterRegistro({ modelo, registroId }: { modelo: Modelo; registroId: number }) {
  const [{ mensajes, actividades }, { tipos, usuarios }, usuario] = await Promise.all([
    obtenerChatter(modelo, registroId), opcionesActividad(), getCurrentUser(),
  ])
  return (
    <Chatter modelo={modelo} registroId={registroId} mensajes={mensajes} actividades={actividades}
      tipos={tipos} usuarios={usuarios} usuarioId={usuario!.uid} />
  )
}
