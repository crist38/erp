// Puente entre el módulo Talleres y Odoo (reemplaza el proxy Express de crist38/talleres).
//
// Cada operario entra con SU usuario de Odoo, para que iniciar, pausar y cerrar órdenes
// quede registrado a su nombre en Odoo. El navegador habla con esta ruta y esta ruta
// reenvía a ODOO_URL, así no hay problemas de CORS y la cookie de Odoo queda en el ERP.
//
// Solo se dejan pasar las rutas JSON-RPC que usa Talleres.

import { NextResponse, type NextRequest } from 'next/server'

const PERMITIDAS = new Set([
  'web/session/authenticate',
  'web/session/get_session_info',
  'web/session/destroy',
  'web/dataset/call_kw',
])

// Cookie de Odoo guardada en el ERP: nombre propio y solo para esta ruta
const COOKIE = 'talleres_odoo_session'
const RUTA_COOKIE = '/api/talleres/odoo'

export async function POST(req: NextRequest, ctx: { params: Promise<{ ruta: string[] }> }) {
  const base = process.env.ODOO_URL?.replace(/\/$/, '')
  if (!base) {
    return NextResponse.json({ error: { message: 'Odoo no está configurado en el ERP (falta ODOO_URL).' } }, { status: 503 })
  }
  const ruta = (await ctx.params).ruta.join('/')
  if (!PERMITIDAS.has(ruta)) return NextResponse.json({ error: { message: 'Ruta no permitida.' } }, { status: 404 })

  const sesion = req.cookies.get(COOKIE)?.value
  let cuerpo = await req.text()
  // La base de datos la pone el ERP (ODOO_DB), el navegador no necesita conocerla
  if (ruta === 'web/session/authenticate') {
    try {
      const json = JSON.parse(cuerpo)
      json.params = { ...json.params, db: process.env.ODOO_DB ?? json.params?.db }
      cuerpo = JSON.stringify(json)
    } catch {
      return NextResponse.json({ error: { message: 'El cuerpo no es JSON.' } }, { status: 400 })
    }
  }
  let res: Response
  try {
    res = await fetch(`${base}/${ruta}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(sesion ? { Cookie: `session_id=${sesion}` } : {}),
      },
      body: cuerpo,
      cache: 'no-store',
      signal: AbortSignal.timeout(60_000),
    })
  } catch (err) {
    console.error('[talleres] No se pudo conectar a Odoo:', err)
    return NextResponse.json({ error: { message: 'No se pudo conectar a Odoo. Verifica que el servidor esté activo.' } }, { status: 502 })
  }

  const salida = new NextResponse(await res.text(), {
    status: res.status,
    headers: { 'Content-Type': res.headers.get('content-type') ?? 'application/json' },
  })

  // Odoo entrega (o renueva) su sesión en la cookie session_id
  for (const c of res.headers.getSetCookie()) {
    const m = c.match(/^session_id=([^;]*)/)
    if (!m) continue
    if (m[1]) {
      salida.cookies.set(COOKIE, m[1], {
        httpOnly: true, sameSite: 'lax', path: RUTA_COOKIE,
        secure: process.env.NODE_ENV === 'production',
        maxAge: 60 * 60 * 24 * 7,
      })
    } else {
      salida.cookies.delete({ name: COOKIE, path: RUTA_COOKIE })
    }
  }
  if (ruta === 'web/session/destroy') salida.cookies.delete({ name: COOKIE, path: RUTA_COOKIE })
  return salida
}
