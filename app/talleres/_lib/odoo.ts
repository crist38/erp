// ============================================================
// Wrapper JSON-RPC para Odoo 19 (antes src/api/odoo.js de crist38/talleres).
// Habla con Odoo a través de /api/talleres/odoo del ERP, que reenvía a ODOO_URL.
// Todos los métodos retornan Promises y manejan sesión expirada
// ============================================================

const BASE_URL = '/api/talleres/odoo'

// Credenciales del usuario logueado: solo en memoria (nunca en localStorage)
// para poder re-autenticar si la sesión de Odoo expira.
let _login: string | null = null
let _password: string | null = null
let _isAuthenticating = false

// Se emite cuando la sesión de Odoo expira y no se puede renovar
export const SESSION_EXPIRED_EVENT = 'odoo:session-expired'

// Usuario de Odoo logueado y centro de trabajo
export interface Operador { uid: number; name: string; login: string }
export interface Workcenter { id: number; name: string; code?: string | false; color?: number }

// ── Primitiva JSON-RPC ──────────────────────────────────────
async function rpc(path: string, params: any, { silent = false } = {}): Promise<any> {
  const payload = {
    jsonrpc: '2.0',
    method: 'call',
    id: Math.floor(Math.random() * 1e9),
    params
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload)
  })

  // Intentar leer el cuerpo aunque sea un error HTTP (Odoo suele enviar JSON útil incluso en 500)
  let json: any
  try {
    json = await res.json()
  } catch (_) {
    // Respuesta no-JSON (ej. página de error de Nginx/Odoo)
    if (!res.ok) {
      const hint = res.status === 502 || res.status === 504
        ? 'No se pudo conectar a Odoo. Verifica que el servidor esté activo y la URL en .env sea correcta.'
        : `HTTP ${res.status}: ${res.statusText}`
      throw new Error(hint)
    }
    throw new Error(`Respuesta inesperada del servidor (${res.status})`)
  }

  if (json.error) {
    const errName = json.error.data?.name || ''
    const errMsg  = json.error.data?.message || json.error.message || ''

    // Sesión expirada → re-autenticar con las credenciales en memoria, o cerrar sesión
    if (errName === 'odoo.exceptions.SessionExpiredException' || errMsg.includes('Session expired') || errMsg.includes('expiró')) {
      if (silent) throw new Error('Sin sesión activa en Odoo')
      if (_login && _password && !_isAuthenticating) {
        _isAuthenticating = true
        try {
          await authenticate(_login, _password)
          _isAuthenticating = false
          return rpc(path, params) // reintentar petición con nueva sesión
        } catch (_) {
          _isAuthenticating = false
        }
      }
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
      throw new Error('La sesión de Odoo expiró. Ingresa nuevamente.')
    }

    // Errores comunes con mensajes claros en español
    if (errName.includes('AccessDenied') || errMsg.includes('Access Denied')) {
      throw new Error('Acceso denegado. Usuario o contraseña incorrectos.')
    }
    if (errMsg.includes('database') && errMsg.toLowerCase().includes('does not exist')) {
      throw new Error(`Base de datos no encontrada. Verifica el nombre exacto en Odoo.`)
    }

    throw new Error(errMsg || `Error Odoo (${errName || res.status})`)
  }

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${res.statusText}`)
  }

  return json.result
}

// ── Autenticación ───────────────────────────────────────────
// Inicia sesión en Odoo con el usuario del operario. Retorna { uid, name, login }.
export async function authenticate(login: string, password: string): Promise<Operador> {
  const result = await rpc('/web/session/authenticate', { login, password })
  if (!result?.uid) throw new Error('Usuario o contraseña incorrectos')
  _login = login
  _password = password
  return { uid: result.uid, name: result.name || login, login }
}

// Sesión activa en el navegador (cookie de Odoo), p. ej. tras recargar la página.
// Retorna { uid, name, login } o null si no hay sesión.
export async function getCurrentSession(): Promise<Operador | null> {
  try {
    const info = await rpc('/web/session/get_session_info', {}, { silent: true })
    if (!info?.uid) return null
    return { uid: info.uid, name: info.name || info.username, login: info.username }
  } catch (_) {
    return null
  }
}

export async function logoutSession() {
  _login = null
  _password = null
  try {
    await rpc('/web/session/destroy', {})
  } catch (_) { /* si falla, la cookie expira sola */ }
}

// ── ORM: search_read ────────────────────────────────────────
export async function searchRead(model: string, domain: any[], fields: string[], opts: { limit?: number; offset?: number; order?: string } = {}): Promise<any[]> {
  return rpc('/web/dataset/call_kw', {
    model,
    method: 'search_read',
    args: [domain],
    kwargs: {
      fields,
      limit: opts.limit || 100,
      offset: opts.offset || 0,
      order: opts.order || 'id desc',
      context: {}
    }
  })
}

// ── ORM: read ───────────────────────────────────────────────
export async function read(model: string, ids: number[], fields: string[]): Promise<any[]> {
  return rpc('/web/dataset/call_kw', {
    model,
    method: 'read',
    args: [ids],
    kwargs: { fields, context: {} }
  })
}

// ── ORM: create ─────────────────────────────────────────────
export async function create(model: string, values: Record<string, any>) {
  return rpc('/web/dataset/call_kw', {
    model,
    method: 'create',
    args: [values],
    kwargs: { context: {} }
  })
}

// ── ORM: write ──────────────────────────────────────────────
export async function write(model: string, ids: number[], values: Record<string, any>) {
  return rpc('/web/dataset/call_kw', {
    model,
    method: 'write',
    args: [ids, values],
    kwargs: { context: {} }
  })
}

// ── Método de negocio genérico ──────────────────────────────
export async function callMethod(model: string, method: string, ids: number[], kwargs: Record<string, any> = {}) {
  return rpc('/web/dataset/call_kw', {
    model,
    method,
    args: [ids],
    kwargs: { context: {}, ...kwargs }
  })
}

// ============================================================
// MÓDULO DE FABRICACIÓN – helpers de alto nivel
// ============================================================

// Centros de trabajo activos
export async function getWorkcenters(): Promise<Workcenter[]> {
  return searchRead(
    'mrp.workcenter',
    [['active', '=', true]],
    ['id', 'name', 'code', 'color']
  )
}

// Órdenes de trabajo de un centro (pendientes + en progreso)
export async function getWorkorders(workcenterId: number): Promise<any[]> {
  const wos = await searchRead(
    'mrp.workorder',
    [
      ['workcenter_id', '=', workcenterId],
      ['state', 'in', ['pending', 'waiting', 'ready', 'progress']]
    ],
    [
      'id', 'name', 'state',
      'production_id', 'product_id',
      'qty_production', 'qty_produced',
      'date_start', 'duration_expected',
      'workcenter_id', 'is_user_working'
    ],
    { order: 'date_start asc' }
  )

  // Cargar 'origin' (número de cotización ej. S00266) desde mrp.production
  try {
    const prodIds = [...new Set(wos.map((w: any) => Array.isArray(w.production_id) ? w.production_id[0] : w.production_id).filter(Boolean))]
    if (prodIds.length > 0) {
      const prods = await read('mrp.production', prodIds, ['id', 'origin'])
      const prodMap = new Map(prods.map((p: any) => [p.id, p.origin]))
      wos.forEach((w: any) => {
        const pId = Array.isArray(w.production_id) ? w.production_id[0] : w.production_id
        w.origin = prodMap.get(pId) || ''
      })
    }
  } catch (_) {
    // Si falla la lectura opcional de origin, continuar normalmente
  }

  return wos
}

// Detalle completo de una orden de trabajo (Odoo 19)
export async function getWorkorderDetail(workorderId: number): Promise<any | null> {
  const [wo] = await read(
    'mrp.workorder',
    [workorderId],
    [
      'id', 'name', 'state',
      'production_id', 'product_id',
      'qty_production', 'qty_produced',
      'date_start', 'duration_expected', 'duration',
      'workcenter_id', 'is_user_working'
    ]
  )

  if (!wo) return null

  // Componentes y Origin: vienen de la orden de fabricación padre (mrp.production)
  try {
    const prodId = Array.isArray(wo.production_id) ? wo.production_id[0] : wo.production_id
    if (prodId) {
      const [prod] = await read('mrp.production', [prodId], ['move_raw_ids', 'origin'])
      wo.origin = prod?.origin || ''

      if (prod?.move_raw_ids?.length) {
        wo.components = await read(
          'stock.move',
          prod.move_raw_ids,
          ['id', 'product_id', 'product_uom_qty', 'quantity_done', 'product_uom', 'state']
        )
      } else {
        wo.components = []
      }
    } else {
      wo.components = []
    }
  } catch (_) {
    wo.components = [] // Los componentes son opcionales; no bloquear si fallan
  }

  return wo
}


// ── Acciones del cronómetro ─────────────────────────────────
export const startWorkorder  = (id: number) => callMethod('mrp.workorder', 'button_start',   [id])
export const pauseWorkorder  = (id: number) => callMethod('mrp.workorder', 'button_pending',  [id])
export const resumeWorkorder = (id: number) => callMethod('mrp.workorder', 'button_start',   [id])

// Lectura mínima para refrescar solo el estado del cronómetro (campos seguros en Odoo 19)
export async function refreshWorkorderState(id: number): Promise<any | null> {
  const [data] = await read('mrp.workorder', [id], ['state', 'duration', 'qty_produced', 'is_user_working'])
  return data || null
}

// Finalizar orden con cantidad producida (Odoo 19: campo qty_producing + button_finish)
export async function finishWorkorder(id: number, qtyProduced: number) {
  // Odoo 19 usa qty_producing en lugar de qty_done
  try {
    await write('mrp.workorder', [id], { qty_producing: qtyProduced })
  } catch (_) {
    // Algunos setups de Odoo no permiten write directo de qty_producing en este estado
  }

  let result: any
  // Finalizar la operación — en Odoo 19 el método es button_finish
  try {
    result = await callMethod('mrp.workorder', 'button_finish', [id])
  } catch (_) {
    // Fallback para versiones anteriores donde el método se llama do_finish
    result = await callMethod('mrp.workorder', 'do_finish', [id])
  }

  // Si esta era la última operación pendiente de la orden de fabricación (mrp.production),
  // hay que VALIDAR la orden (button_mark_done) para que el semielaborado quede disponible
  // como componente del siguiente taller de la secuencia (ej. Perfiles PVC → Armado PVC).
  // Sin este paso, la operación queda "terminada" pero la orden nunca avanza en Odoo.
  let productionValidated = false
  let productionError: string | null = null
  try {
    const [wo] = await read('mrp.workorder', [id], ['production_id'])
    const prodId = Array.isArray(wo?.production_id) ? wo.production_id[0] : wo?.production_id
    if (prodId) {
      const siblings = await searchRead(
        'mrp.workorder',
        [['production_id', '=', prodId]],
        ['id', 'state']
      )
      const allDone = siblings.length > 0 && siblings.every((s: any) => s.state === 'done')
      if (allDone) {
        await callMethod('mrp.production', 'button_mark_done', [prodId])
        productionValidated = true
      }
    }
  } catch (err: any) {
    // No bloquear el cierre de la operación por esto — pero informar al llamador
    // para que avise al operario que debe validarse manualmente en Odoo.
    productionError = err.message
    console.warn('No se pudo validar automáticamente la orden de fabricación:', err.message)
  }

  return { ...result, _productionValidated: productionValidated, _productionError: productionError }
}

// Registrar merma/scrap
export async function registerScrap(productionId: number, productId: number, qty: number, uomId: number | false, locationId?: number) {
  return create('mrp.scrap', {
    production_id: productionId,
    product_id: productId,
    scrap_qty: qty,
    product_uom_id: uomId,
    location_id: locationId || false
  })
}
