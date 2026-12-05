// Recibe las cotizaciones que guarda el cotizador Termopanel y las enlaza a su oportunidad.
// Autenticación: cabecera "Authorization: Bearer <INTEGRACION_COTIZADOR_TOKEN>".
// Ver lib/crm/cotizaciones.ts para el formato y las reglas.

import { timingSafeEqual } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { NextResponse, type NextRequest } from 'next/server'
import { leerCotizacion, recibirCotizacion } from '@/lib/crm/cotizaciones'

const MIN_TOKEN = 32

function autorizado(req: NextRequest): boolean {
  const token = process.env.INTEGRACION_COTIZADOR_TOKEN
  if (!token || token.length < MIN_TOKEN) return false
  const recibido = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const a = Buffer.from(recibido)
  const b = Buffer.from(token)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function POST(req: NextRequest) {
  if (!process.env.INTEGRACION_COTIZADOR_TOKEN) {
    return NextResponse.json({ error: 'La integración con el cotizador no está configurada.' }, { status: 503 })
  }
  if (!autorizado(req)) return NextResponse.json({ error: 'No autorizado.' }, { status: 401 })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'El cuerpo no es JSON.' }, { status: 400 })
  }
  const leido = leerCotizacion(body)
  if ('error' in leido) return NextResponse.json({ error: leido.error }, { status: 400 })

  try {
    const r = await recibirCotizacion(leido.datos)
    if (r.enlazada) revalidatePath('/crm')
    return NextResponse.json(r)
  } catch (err) {
    console.error('Error al recibir cotización del cotizador:', err)
    return NextResponse.json({ error: 'No se pudo guardar la cotización.' }, { status: 500 })
  }
}
