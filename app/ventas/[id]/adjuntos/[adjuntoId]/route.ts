import { and, eq } from 'drizzle-orm'
import { getCurrentUser } from '@/app/actions/auth'
import { getDb, schema } from '@/lib/db'
import { puedeAcceder } from '@/lib/roles'

// Descarga de un adjunto de la venta (PDF de WinPerfil, etc.)
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; adjuntoId: string }> }) {
  const user = await getCurrentUser()
  if (!user || !puedeAcceder(user.rol, '/ventas')) return new Response('No autorizado', { status: 403 })
  const { id, adjuntoId } = await params
  const [a] = await getDb().select().from(schema.ventaAdjuntos)
    .where(and(eq(schema.ventaAdjuntos.id, Number(adjuntoId)), eq(schema.ventaAdjuntos.ventaId, Number(id)))).limit(1)
  if (!a) return new Response('No encontrado', { status: 404 })
  return new Response(new Uint8Array(a.contenido), {
    headers: {
      'Content-Type': a.tipoMime,
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.nombre)}`,
      'Cache-Control': 'private, no-store',
    },
  })
}
