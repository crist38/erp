// Talleres sobre la base propia (MODO_FABRICACION=propio).
// La app de operarios (/talleres) habla JSON-RPC como si fuera Odoo (mrp.workcenter, mrp.workorder,
// mrp.production, stock.move, mrp.scrap). Aquí se responden esas mismas llamadas con los talleres
// y las órdenes del ERP, así la app no cambia. El operario entra con su usuario del ERP.

import { and, eq, inArray, sql } from 'drizzle-orm'
import { getDb, schema } from '@/lib/db'
import { verifyPassword } from '@/lib/auth/password'
import type { EstadoOt } from '@/lib/db/schema'
import type { SessionData } from '@/lib/session'
import { ErrorFabricacion, iniciarOt, minutosTrabajados, pausarOt, registrarMerma, terminarOt } from './servicio'

export class ErrorRpc extends Error {
  constructor(message: string, public nombre = 'odoo.exceptions.UserError') { super(message) }
}

export const sesionExpirada = () => new ErrorRpc('Session expired', 'odoo.exceptions.SessionExpiredException')

/** Valida usuario y contraseña del ERP. Pueden entrar Taller y Administración. */
export async function autenticarOperario(login: string, password: string): Promise<SessionData> {
  const email = login.trim().toLowerCase()
  const [u] = await getDb().select().from(schema.usuarios).where(sql`lower(${schema.usuarios.email}) = ${email}`).limit(1)
  const ok = u?.activo && await verifyPassword(password, u.passwordHash)
  if (!u || !ok) throw new ErrorRpc('Access Denied', 'odoo.exceptions.AccessDenied')
  if (u.rol !== 'taller' && u.rol !== 'administracion') throw new ErrorRpc('Tu usuario no tiene el rol Taller. Pide acceso a Administración.')
  await getDb().update(schema.usuarios).set({ ultimoAcceso: new Date() }).where(eq(schema.usuarios.id, u.id))
  return { uid: u.id, email: u.email, nombre: u.nombre, rol: u.rol }
}

export const infoSesion = (s: SessionData) => ({ uid: s.uid, name: s.nombre, username: s.email, db: 'erp' })

// ---------- Forma de Odoo ----------

const ESTADO: Record<EstadoOt, string> = {
  espera: 'waiting', lista: 'ready', en_curso: 'progress', pausada: 'progress', terminada: 'done', cancelada: 'cancel',
}

type Dominio = [string, string, unknown][]

function cumple(registro: Record<string, unknown>, dominio: Dominio): boolean {
  return dominio.every((d) => {
    if (!Array.isArray(d)) return true
    const [campo, op, valor] = d
    let v = registro[campo]
    if (Array.isArray(v)) v = v[0]
    switch (op) {
      case '=': return v === valor
      case '!=': return v !== valor
      case 'in': return Array.isArray(valor) && valor.includes(v)
      case 'not in': return Array.isArray(valor) && !valor.includes(v)
      default: return true
    }
  })
}

const valorDominio = (dominio: Dominio, campo: string) => dominio.find((d) => Array.isArray(d) && d[0] === campo && d[1] === '=')?.[2]

function soloCampos(r: Record<string, unknown>, fields?: string[]) {
  if (!fields?.length) return r
  return Object.fromEntries(['id', ...fields].filter((f) => f in r).map((f) => [f, r[f]]))
}

async function workorders(filtro: { ids?: number[]; tallerId?: number; ofId?: number }, uid: number) {
  const db = getDb()
  const ot = schema.ordenesTrabajo
  const cond = []
  if (filtro.ids) cond.push(inArray(ot.id, filtro.ids.length ? filtro.ids : [0]))
  if (filtro.tallerId != null) cond.push(eq(ot.tallerId, filtro.tallerId))
  if (filtro.ofId != null) cond.push(eq(ot.ofId, filtro.ofId))
  if (!filtro.ids && filtro.ofId == null) cond.push(inArray(ot.estado, ['espera', 'lista', 'en_curso', 'pausada']))
  const filas = await db.select({
    ot, ofNumero: schema.ordenesFabricacion.numero, ofDescripcion: schema.ordenesFabricacion.descripcion,
    taller: schema.talleres.nombre,
  }).from(ot)
    .innerJoin(schema.ordenesFabricacion, eq(schema.ordenesFabricacion.id, ot.ofId))
    .innerJoin(schema.talleres, eq(schema.talleres.id, ot.tallerId))
    .where(and(...cond)).orderBy(ot.id).limit(500)
  const tiempos = await minutosTrabajados(filas.map((f) => f.ot.id))
  return filas.map(({ ot: o, ofNumero, ofDescripcion, taller }) => {
    const t = tiempos.get(o.id)
    const hecha = o.estado === 'terminada' ? Number(o.cantidadHecha) : 0
    return {
      id: o.id, name: o.nombre, state: ESTADO[o.estado],
      production_id: [o.ofId, ofNumero], product_id: [o.ofId, ofDescripcion],
      qty_production: Number(o.cantidad), qty_produced: hecha, qty_remaining: Math.max(0, Number(o.cantidad) - hecha),
      date_start: (o.iniciadaEn ?? null) && o.iniciadaEn!.toISOString().replace('T', ' ').slice(0, 19),
      duration_expected: Number(o.duracionPrevista), duration: Math.round((t?.minutos ?? 0) * 100) / 100,
      workcenter_id: [o.tallerId, taller], is_user_working: !!t?.trabajando.includes(uid),
    }
  })
}

async function origenDeOfs(ids: number[]) {
  const db = getDb()
  const ofs = await db.select({ id: schema.ordenesFabricacion.id, numero: schema.ordenesFabricacion.numero, venta: schema.ventas.numero })
    .from(schema.ordenesFabricacion).leftJoin(schema.ventas, eq(schema.ventas.id, schema.ordenesFabricacion.ventaId))
    .where(inArray(schema.ordenesFabricacion.id, ids.length ? ids : [0]))
  const comps = await db.select({ id: schema.ofComponentes.id, ofId: schema.ofComponentes.ofId }).from(schema.ofComponentes)
    .where(inArray(schema.ofComponentes.ofId, ids.length ? ids : [0])).orderBy(schema.ofComponentes.secuencia)
  return ofs.map((o) => ({
    id: o.id, name: o.numero, origin: o.venta ?? '', state: 'confirmed',
    move_raw_ids: comps.filter((c) => c.ofId === o.id).map((c) => c.id),
  }))
}

async function movimientos(ids: number[]) {
  const comps = await getDb().select().from(schema.ofComponentes).where(inArray(schema.ofComponentes.id, ids.length ? ids : [0]))
    .orderBy(schema.ofComponentes.secuencia)
  return comps.map((c) => ({
    id: c.id, product_id: [c.id, c.nota ? `${c.descripcion} (${c.nota})` : c.descripcion],
    product_uom_qty: Number(c.cantidad), quantity_done: 0, product_uom: [c.id, c.unidad], state: 'confirmed',
  }))
}

async function talleresDe(uid: number) {
  const db = getDb()
  const asignados = await db.select({ tallerId: schema.operariosTalleres.tallerId }).from(schema.operariosTalleres)
    .where(eq(schema.operariosTalleres.usuarioId, uid))
  const todos = await db.select().from(schema.talleres).where(eq(schema.talleres.activo, true)).orderBy(schema.talleres.secuencia)
  const ver = asignados.length ? todos.filter((t) => asignados.some((a) => a.tallerId === t.id)) : todos
  return ver.map((t, i) => ({ id: t.id, name: t.nombre, code: t.codigo, color: i + 1, active: true }))
}

// ---------- call_kw ----------

export async function llamar(sesion: SessionData, p: { model?: string; method?: string; args?: unknown[]; kwargs?: Record<string, unknown> }) {
  const { model, method } = p
  const args = p.args ?? []
  const kwargs = p.kwargs ?? {}
  const fields = kwargs.fields as string[] | undefined
  const uid = sesion.uid
  try {
    if (method === 'search_read') {
      const dominio = (args[0] ?? kwargs.domain ?? []) as Dominio
      let filas: Record<string, unknown>[]
      if (model === 'mrp.workcenter') filas = await talleresDe(uid)
      else if (model === 'mrp.workorder') {
        filas = await workorders({
          tallerId: valorDominio(dominio, 'workcenter_id') as number | undefined,
          ofId: valorDominio(dominio, 'production_id') as number | undefined,
        }, uid)
      } else throw new ErrorRpc(`Modelo no disponible en el ERP: ${model}`)
      return filas.filter((r) => cumple(r, dominio)).map((r) => soloCampos(r, fields))
    }
    if (method === 'read') {
      const ids = (args[0] ?? []) as number[]
      let filas: Record<string, unknown>[]
      if (model === 'mrp.workorder') filas = await workorders({ ids }, uid)
      else if (model === 'mrp.production') filas = await origenDeOfs(ids)
      else if (model === 'stock.move') filas = await movimientos(ids)
      else throw new ErrorRpc(`Modelo no disponible en el ERP: ${model}`)
      return filas.map((r) => soloCampos(r, fields))
    }
    if (model === 'mrp.workorder') {
      const ids = (args[0] ?? []) as number[]
      if (method === 'write') {
        const valores = (args[1] ?? {}) as Record<string, unknown>
        if (typeof valores.qty_producing === 'number') {
          await getDb().update(schema.ordenesTrabajo).set({ cantidadHecha: String(valores.qty_producing) })
            .where(and(inArray(schema.ordenesTrabajo.id, ids), inArray(schema.ordenesTrabajo.estado, ['lista', 'en_curso', 'pausada', 'espera'])))
        }
        return true
      }
      for (const id of ids) {
        if (method === 'button_start') await iniciarOt(id, uid)
        else if (method === 'button_pending') await pausarOt(id, uid)
        else if (method === 'button_finish' || method === 'do_finish') {
          const [o] = await getDb().select({ hecha: schema.ordenesTrabajo.cantidadHecha }).from(schema.ordenesTrabajo).where(eq(schema.ordenesTrabajo.id, id))
          await terminarOt(id, uid, o && Number(o.hecha) > 0 ? Number(o.hecha) : undefined)
        } else throw new ErrorRpc(`Acción no disponible en el ERP: ${method}`)
      }
      return true
    }
    // La OF se cierra sola al terminar su última OT
    if (model === 'mrp.production' && method === 'button_mark_done') return true
    if (model === 'mrp.scrap' && method === 'create') {
      const v = (args[0] ?? {}) as Record<string, number>
      await registrarMerma({ ofId: v.production_id, componenteId: v.product_id, cantidad: Number(v.scrap_qty), usuarioId: uid })
      return 1
    }
    throw new ErrorRpc(`Llamada no disponible en el ERP: ${model}.${method}`)
  } catch (e) {
    if (e instanceof ErrorFabricacion) throw new ErrorRpc(e.message)
    throw e
  }
}
