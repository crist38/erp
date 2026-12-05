// Puente entre el módulo Talleres y Odoo (reemplaza el proxy Express de crist38/talleres).
//
// Cada operario entra con SU usuario de Odoo, para que iniciar, pausar y cerrar órdenes
// quede registrado a su nombre en Odoo. El navegador habla con esta ruta y esta ruta
// reenvía a ODOO_URL, así no hay problemas de CORS y la cookie de Odoo queda en el ERP.
//
// Solo se dejan pasar las rutas JSON-RPC que usa Talleres.
//
// Con MODO_FABRICACION=propio no se llama a Odoo: las mismas rutas se responden con las órdenes
// del ERP (lib/fabricacion/talleresOdoo.ts) y el operario entra con su usuario del ERP.

import { NextResponse, type NextRequest } from 'next/server'
import { modoFabricacion } from '@/lib/ventas/modo'
import { createSessionToken, SESSION_COOKIE, SESSION_MAX_AGE, verifySessionToken } from '@/lib/session'
import { autenticarOperario, ErrorRpc, infoSesion, llamar, sesionExpirada } from '@/lib/fabricacion/talleresOdoo'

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
  if (modoFabricacion() === 'propio') return responderConErp(req, (await ctx.params).ruta.join('/'))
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

// ---------- MODO_FABRICACION=propio ----------

const COOKIE_ERP = 'talleres_erp_session'

function rpcError(id: unknown, e: unknown) {
  const err = e instanceof ErrorRpc ? e : null
  if (!err) console.error('[talleres] Error en el ERP:', e)
  const message = err ? err.message : 'Error interno del ERP.'
  return NextResponse.json({ jsonrpc: '2.0', id, error: { code: 200, message, data: { name: err?.nombre ?? 'Exception', message } } })
}

async function responderConErp(req: NextRequest, ruta: string) {
  if (!PERMITIDAS.has(ruta)) return NextResponse.json({ error: { message: 'Ruta no permitida.' } }, { status: 404 })
  let cuerpo: { id?: unknown; params?: Record<string, unknown> }
  try {
    cuerpo = await req.json()
  } catch {
    return NextResponse.json({ error: { message: 'El cuerpo no es JSON.' } }, { status: 400 })
  }
  const id = cuerpo.id ?? null
  const params = cuerpo.params ?? {}
  const ok = (result: unknown) => NextResponse.json({ jsonrpc: '2.0', id, result })
  try {
    if (ruta === 'web/session/authenticate') {
      const sesion = await autenticarOperario(String(params.login ?? ''), String(params.password ?? ''))
      const token = await createSessionToken(sesion)
      if (!token) throw new ErrorRpc('El servidor no está configurado correctamente (SESSION_SECRET).')
      const res = ok(infoSesion(sesion))
      res.cookies.set(COOKIE_ERP, token, {
        httpOnly: true, sameSite: 'lax', path: RUTA_COOKIE, secure: process.env.NODE_ENV === 'production', maxAge: SESSION_MAX_AGE,
      })
      return res
    }
    if (ruta === 'web/session/destroy') {
      const res = ok(true)
      res.cookies.delete({ name: COOKIE_ERP, path: RUTA_COOKIE })
      return res
    }
    // Sesión propia de Talleres o, si el operario ya entró al ERP en este equipo, la del ERP
    let sesion = await verifySessionToken(req.cookies.get(COOKIE_ERP)?.value)
    if (!sesion) {
      const erp = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value)
      if (erp && (erp.rol === 'taller' || erp.rol === 'administracion')) sesion = erp
    }
    if (!sesion) throw sesionExpirada()
    if (ruta === 'web/session/get_session_info') return ok(infoSesion(sesion))
    return ok(await llamar(sesion, params as Parameters<typeof llamar>[1]))
  } catch (e) {
    return rpcError(id, e)
  }
}
