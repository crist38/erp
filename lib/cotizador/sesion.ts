// Sesión del cotizador dentro del ERP.
//
// El cotizador sigue escribiendo en Odoo (ventas, órdenes de fabricación, compras),
// y Odoo necesita saber qué usuario suyo hace cada cosa (vendedor de la venta, etc.).
// Por eso la sesión que usan las acciones del cotizador es la del ERP, pero con el
// uid de Odoo del usuario (usuarios.odoo_uid).
//
// Si el usuario no está enlazado a Odoo, se busca en Odoo por su email y se guarda
// el enlace. Si Odoo no está configurado o no responde, retorna null: las acciones
// responden "No autorizado" y los cotizadores guardan en Firebase, igual que
// cuando Odoo estaba suspendido.

import { eq } from 'drizzle-orm'
import { getCurrentUser } from '@/app/actions/auth'
import { getDb, schema } from '@/lib/db'
import { odoo } from '@/lib/odoo'
import { ventasPropias } from '@/lib/ventas/modo'

export interface SesionCotizador {
  /** uid del usuario en Odoo */
  uid: number
  email: string
  nombre: string
  /** id del usuario en el ERP */
  usuarioId: number
}

// Roles que usan el cotizador (Administración entra a todo)
const ROLES_COTIZADOR = ['vendedor', 'taller'] as const

export function odooConfigurado(): boolean {
  return !!(process.env.ODOO_URL && process.env.ODOO_DB && process.env.ODOO_USERNAME &&
    (process.env.ODOO_API_KEY || process.env.ODOO_PASSWORD))
}

/** Usuario del ERP con sesión y permiso para el cotizador, sin exigir Odoo. */
export async function getUsuarioCotizador() {
  const user = await getCurrentUser()
  if (!user) return null
  if (user.rol !== 'administracion' && !(ROLES_COTIZADOR as readonly string[]).includes(user.rol)) return null
  return user
}

/** Busca el uid de Odoo del usuario del ERP, enlazándolo por email la primera vez. */
export async function odooUidDeUsuario(usuarioId: number, email: string): Promise<number | null> {
  const db = getDb()
  const [u] = await db.select({ odooUid: schema.usuarios.odooUid }).from(schema.usuarios)
    .where(eq(schema.usuarios.id, usuarioId)).limit(1)
  if (u?.odooUid) return u.odooUid
  if (!odooConfigurado() || !email) return null

  try {
    const encontrados: { id: number }[] = await odoo.executeKw('res.users', 'search_read',
      [['|', ['login', '=ilike', email], ['email', '=ilike', email]]], { fields: ['id'], limit: 1 })
    const uid = encontrados[0]?.id
    if (!uid) return null
    // Si otro usuario del ERP ya tiene ese uid, no se pisa (índice único)
    const [ocupado] = await db.select({ id: schema.usuarios.id }).from(schema.usuarios)
      .where(eq(schema.usuarios.odooUid, uid)).limit(1)
    if (ocupado && ocupado.id !== usuarioId) return null
    await db.update(schema.usuarios).set({ odooUid: uid, actualizadoEn: new Date() })
      .where(eq(schema.usuarios.id, usuarioId))
    return uid
  } catch (err) {
    console.error('No se pudo buscar el usuario en Odoo:', err)
    return null
  }
}

/**
 * Sesión para las acciones que trabajan con Odoo. Retorna null si no hay sesión en el ERP,
 * el rol no usa el cotizador, Odoo no está configurado o el usuario no existe en Odoo.
 */
export async function getSession(): Promise<SesionCotizador | null> {
  const user = await getUsuarioCotizador()
  if (!user || !odooConfigurado()) return null
  const uid = await odooUidDeUsuario(user.uid, user.email)
  if (!uid) return null
  return { uid, email: user.email, nombre: user.nombre, usuarioId: user.uid }
}

/**
 * Sesión para guardar cotizaciones. Con MODO_VENTAS=propio no hace falta Odoo:
 * basta el usuario del ERP (uid queda en 0 si no está enlazado a Odoo).
 */
export async function getSesionVentas(): Promise<SesionCotizador | null> {
  if (!ventasPropias()) return getSession()
  const user = await getUsuarioCotizador()
  if (!user) return null
  const uid = odooConfigurado() ? await odooUidDeUsuario(user.uid, user.email) : null
  return { uid: uid ?? 0, email: user.email, nombre: user.nombre, usuarioId: user.uid }
}
