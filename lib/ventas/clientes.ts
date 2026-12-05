// Clientes del cotizador cuando las ventas son propias: la tabla contactos del ERP,
// con la misma forma que los res.partner de Odoo para no cambiar las pantallas.

import { and, eq, ilike, or, sql } from 'drizzle-orm'
import { getDb, schema } from '@/lib/db'
import type { CustomerInput, OdooCustomer } from '@/lib/cotizador/odoo-customers'

const c = schema.contactos

const comoOdoo = (x: { id: number; nombre: string; email: string | null; rut: string | null; telefono: string | null }): OdooCustomer => ({
  id: x.id, name: x.nombre, email: x.email || false, vat: x.rut || false, phone: x.telefono || false,
})

const columnas = { id: c.id, nombre: c.nombre, email: c.email, rut: c.rut, telefono: c.telefono }

/** RUT sin puntos ni guion, en mayúsculas, para comparar. */
export const rutNormalizado = (rut: string) => rut.replace(/[^0-9kK]/g, '').toUpperCase()

export async function buscarClientes(q: string): Promise<OdooCustomer[]> {
  const t = `%${q.trim()}%`
  const rut = rutNormalizado(q)
  const filas = await getDb().select(columnas).from(c)
    .where(and(eq(c.activo, true), or(
      ilike(c.nombre, t), ilike(c.email, t),
      rut.length >= 3 ? sql`regexp_replace(upper(coalesce(${c.rut}, '')), '[^0-9K]', '', 'g') like ${`%${rut}%`}` : undefined,
    )))
    .orderBy(c.nombre).limit(10)
  return filas.map(comoOdoo)
}

/** Busca por RUT y luego por nombre exacto; si no existe, lo crea como cliente. */
export async function obtenerOCrearCliente(d: CustomerInput): Promise<number> {
  const db = getDb()
  const rut = d.vat ? rutNormalizado(d.vat) : ''
  if (rut) {
    const [x] = await db.select({ id: c.id }).from(c)
      .where(sql`regexp_replace(upper(coalesce(${c.rut}, '')), '[^0-9K]', '', 'g') = ${rut}`).limit(1)
    if (x) return x.id
  }
  const nombre = (d.name || 'Cliente sin nombre').trim()
  if (!rut) {
    const [x] = await db.select({ id: c.id }).from(c).where(sql`lower(${c.nombre}) = lower(${nombre})`).limit(1)
    if (x) return x.id
  }
  const [nuevo] = await db.insert(c).values({
    nombre, rut: d.vat?.trim() || null, email: d.email?.trim() || null, telefono: d.phone?.trim() || null,
    esEmpresa: !!d.is_company, esCliente: true,
  }).returning({ id: c.id })
  return nuevo.id
}

export async function leerCliente(id: number): Promise<OdooCustomer | null> {
  const [x] = await getDb().select(columnas).from(c).where(eq(c.id, id)).limit(1)
  return x ? comoOdoo(x) : null
}
