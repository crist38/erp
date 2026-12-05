'use server'

// Chatter: notas, actividades programadas e historial de cualquier registro
// (oportunidades, contactos y, más adelante, ventas, fabricación y tickets).

import { revalidatePath } from 'next/cache'
import { and, asc, desc, eq, inArray, lt, gte, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { getDb, schema } from '@/lib/db'
import type { Modelo } from '@/lib/db/schema'
import { requireRol } from '@/app/actions/auth'
import { registrarMensaje } from '@/lib/chatter/seguimiento'
import type { Rol } from '@/lib/roles'

// Quién puede ver y escribir en el chatter de cada tipo de registro (Administración siempre)
const ROLES: Record<Modelo, Rol[]> = {
  oportunidad: ['vendedor'],
  contacto: ['vendedor', 'bodega'],
  venta: ['vendedor'],
  orden_fabricacion: ['vendedor', 'taller', 'bodega'],
}

// Página donde se ve cada registro, para refrescarla después de un cambio
const RUTAS: Record<Modelo, (id: number) => string> = {
  oportunidad: (id) => `/crm/${id}`,
  contacto: (id) => `/contactos/${id}`,
  venta: (id) => `/ventas/${id}`,
  orden_fabricacion: (id) => `/fabricacion/${id}`,
}

function modeloValido(m: string): m is Modelo {
  return m in ROLES
}

async function permitir(modelo: string) {
  if (!modeloValido(modelo)) throw new Error('Tipo de registro desconocido.')
  return requireRol(...ROLES[modelo])
}

function refrescar(modelo: Modelo, id: number) {
  revalidatePath(RUTAS[modelo](id))
  revalidatePath('/crm')
}

export interface MensajeChatter {
  id: number
  tipo: 'nota' | 'cambio' | 'actividad' | 'sistema'
  cuerpo: string | null
  creadoEn: Date
  autor: string | null
  tipoActividad: { nombre: string; icono: string } | null
  cambios: { id: number; etiqueta: string; valorAnterior: string | null; valorNuevo: string | null }[]
}

export interface ActividadPendiente {
  id: number
  resumen: string | null
  nota: string | null
  vence: Date
  tipo: { id: number; nombre: string; icono: string }
  asignadaA: { id: number; nombre: string }
}

/** Mensajes (del más nuevo al más antiguo) y actividades pendientes (la más próxima primero) de un registro. */
export async function obtenerChatter(modelo: Modelo, registroId: number) {
  await permitir(modelo)
  const db = getDb()
  const asignado = alias(schema.usuarios, 'asignado')

  const [mensajes, actividades] = await Promise.all([
    db.select({
      id: schema.mensajes.id,
      tipo: schema.mensajes.tipo,
      cuerpo: schema.mensajes.cuerpo,
      creadoEn: schema.mensajes.creadoEn,
      autor: schema.usuarios.nombre,
      tipoNombre: schema.tiposActividad.nombre,
      tipoIcono: schema.tiposActividad.icono,
    }).from(schema.mensajes)
      .leftJoin(schema.usuarios, eq(schema.usuarios.id, schema.mensajes.autorId))
      .leftJoin(schema.tiposActividad, eq(schema.tiposActividad.id, schema.mensajes.tipoActividadId))
      .where(and(eq(schema.mensajes.modelo, modelo), eq(schema.mensajes.registroId, registroId)))
      .orderBy(desc(schema.mensajes.creadoEn), desc(schema.mensajes.id))
      .limit(300),
    db.select({
      id: schema.actividades.id,
      resumen: schema.actividades.resumen,
      nota: schema.actividades.nota,
      vence: schema.actividades.vence,
      tipoId: schema.tiposActividad.id,
      tipoNombre: schema.tiposActividad.nombre,
      tipoIcono: schema.tiposActividad.icono,
      asignadaAId: asignado.id,
      asignadaANombre: asignado.nombre,
    }).from(schema.actividades)
      .innerJoin(schema.tiposActividad, eq(schema.tiposActividad.id, schema.actividades.tipoId))
      .innerJoin(asignado, eq(asignado.id, schema.actividades.asignadaAId))
      .where(and(eq(schema.actividades.modelo, modelo), eq(schema.actividades.registroId, registroId)))
      .orderBy(asc(schema.actividades.vence)),
  ])

  const ids = mensajes.map((m) => m.id)
  const cambios = ids.length
    ? await db.select().from(schema.mensajeCambios).where(inArray(schema.mensajeCambios.mensajeId, ids))
    : []

  return {
    mensajes: mensajes.map((m): MensajeChatter => ({
      id: m.id, tipo: m.tipo, cuerpo: m.cuerpo, creadoEn: m.creadoEn, autor: m.autor,
      tipoActividad: m.tipoNombre ? { nombre: m.tipoNombre, icono: m.tipoIcono! } : null,
      cambios: cambios.filter((c) => c.mensajeId === m.id)
        .map(({ id, etiqueta, valorAnterior, valorNuevo }) => ({ id, etiqueta, valorAnterior, valorNuevo })),
    })),
    actividades: actividades.map((a): ActividadPendiente => ({
      id: a.id, resumen: a.resumen, nota: a.nota, vence: a.vence,
      tipo: { id: a.tipoId, nombre: a.tipoNombre, icono: a.tipoIcono },
      asignadaA: { id: a.asignadaAId, nombre: a.asignadaANombre },
    })),
  }
}

/** Tipos de actividad y usuarios a los que se les puede asignar una. */
export async function opcionesActividad() {
  await requireRol('vendedor', 'bodega')
  const db = getDb()
  const [tipos, usuarios] = await Promise.all([
    db.select({
      id: schema.tiposActividad.id, nombre: schema.tiposActividad.nombre,
      icono: schema.tiposActividad.icono, diasPorDefecto: schema.tiposActividad.diasPorDefecto,
    }).from(schema.tiposActividad).where(eq(schema.tiposActividad.activo, true))
      .orderBy(asc(schema.tiposActividad.secuencia)),
    db.select({ id: schema.usuarios.id, nombre: schema.usuarios.nombre }).from(schema.usuarios)
      .where(eq(schema.usuarios.activo, true)).orderBy(asc(schema.usuarios.nombre)),
  ])
  return { tipos, usuarios }
}

/** Agrega una nota interna al historial. */
export async function registrarNota(modelo: Modelo, registroId: number, texto: string) {
  const usuario = await permitir(modelo)
  const cuerpo = texto.trim()
  if (!cuerpo) throw new Error('Escribe la nota.')
  if (cuerpo.length > 10_000) throw new Error('La nota es demasiado larga.')
  await registrarMensaje(getDb(), { modelo, registroId, tipo: 'nota', cuerpo, autorId: usuario.uid })
  refrescar(modelo, registroId)
}

/** Programa una actividad (llamada, reunión, visita...) para un usuario. `vence` en formato AAAA-MM-DD o AAAA-MM-DDTHH:MM. */
export async function programarActividad(modelo: Modelo, registroId: number, datos: {
  tipoId: number
  vence: string
  asignadaAId: number
  resumen: string
  nota: string
}) {
  const usuario = await permitir(modelo)
  const db = getDb()
  const [tipo] = await db.select().from(schema.tiposActividad).where(eq(schema.tiposActividad.id, datos.tipoId)).limit(1)
  if (!tipo) throw new Error('Elige el tipo de actividad.')
  const [asignado] = await db.select().from(schema.usuarios)
    .where(and(eq(schema.usuarios.id, datos.asignadaAId), eq(schema.usuarios.activo, true))).limit(1)
  if (!asignado) throw new Error('Elige a quién se le asigna.')
  const vence = leerFecha(datos.vence)
  if (!vence) throw new Error('La fecha no es válida.')

  await db.insert(schema.actividades).values({
    modelo, registroId, tipoId: tipo.id, vence,
    resumen: datos.resumen.trim().slice(0, 300) || null,
    nota: datos.nota.trim().slice(0, 5000) || null,
    asignadaAId: asignado.id, creadaPorId: usuario.uid,
  })
  refrescar(modelo, registroId)
}

/**
 * Marca una actividad como hecha: se borra de las pendientes y queda un mensaje en el historial
 * con el comentario de cómo resultó (igual que en Odoo).
 */
export async function completarActividad(id: number, comentario: string) {
  const db = getDb()
  const [act] = await db.select().from(schema.actividades).where(eq(schema.actividades.id, id)).limit(1)
  if (!act) throw new Error('La actividad ya no existe.')
  const usuario = await permitir(act.modelo)

  const partes = [act.resumen, comentario.trim()].filter(Boolean)
  await db.transaction(async (tx) => {
    await tx.delete(schema.actividades).where(eq(schema.actividades.id, id))
    await tx.insert(schema.mensajes).values({
      modelo: act.modelo, registroId: act.registroId, tipo: 'actividad',
      cuerpo: partes.join('\n') || null, autorId: usuario.uid, tipoActividadId: act.tipoId,
    })
  })
  refrescar(act.modelo, act.registroId)
}

/** Borra una actividad pendiente sin registrarla como hecha. */
export async function cancelarActividad(id: number) {
  const db = getDb()
  const [act] = await db.select().from(schema.actividades).where(eq(schema.actividades.id, id)).limit(1)
  if (!act) return
  await permitir(act.modelo)
  await db.delete(schema.actividades).where(eq(schema.actividades.id, id))
  refrescar(act.modelo, act.registroId)
}

export type FiltroMisActividades = 'vencidas' | 'hoy' | 'proximas' | 'todas'

/** Actividades pendientes asignadas al usuario, con el título del registro al que pertenecen. */
export async function misActividades(filtro: FiltroMisActividades) {
  const usuario = await requireRol('vendedor', 'bodega')
  const db = getDb()
  const { inicio, fin } = limitesHoy()
  const filtros: SQL[] = [eq(schema.actividades.asignadaAId, usuario.uid)]
  if (filtro === 'vencidas') filtros.push(lt(schema.actividades.vence, inicio))
  if (filtro === 'hoy') filtros.push(gte(schema.actividades.vence, inicio), lt(schema.actividades.vence, fin))
  if (filtro === 'proximas') filtros.push(gte(schema.actividades.vence, fin))

  const filas = await db.select({
    id: schema.actividades.id,
    modelo: schema.actividades.modelo,
    registroId: schema.actividades.registroId,
    resumen: schema.actividades.resumen,
    nota: schema.actividades.nota,
    vence: schema.actividades.vence,
    tipoNombre: schema.tiposActividad.nombre,
    tipoIcono: schema.tiposActividad.icono,
  }).from(schema.actividades)
    .innerJoin(schema.tiposActividad, eq(schema.tiposActividad.id, schema.actividades.tipoId))
    .where(and(...filtros))
    .orderBy(asc(schema.actividades.vence))
    .limit(500)

  // Títulos de los registros
  const idsOp = filas.filter((f) => f.modelo === 'oportunidad').map((f) => f.registroId)
  const idsCo = filas.filter((f) => f.modelo === 'contacto').map((f) => f.registroId)
  const idsVe = filas.filter((f) => f.modelo === 'venta').map((f) => f.registroId)
  const idsOf = filas.filter((f) => f.modelo === 'orden_fabricacion').map((f) => f.registroId)
  const [ops, cos, ves, ofs] = await Promise.all([
    idsOp.length ? db.select({ id: schema.crmOportunidades.id, titulo: schema.crmOportunidades.titulo })
      .from(schema.crmOportunidades).where(inArray(schema.crmOportunidades.id, idsOp)) : [],
    idsCo.length ? db.select({ id: schema.contactos.id, titulo: schema.contactos.nombre })
      .from(schema.contactos).where(inArray(schema.contactos.id, idsCo)) : [],
    idsVe.length ? db.select({ id: schema.ventas.id, titulo: schema.ventas.numero })
      .from(schema.ventas).where(inArray(schema.ventas.id, idsVe)) : [],
    idsOf.length ? db.select({ id: schema.ordenesFabricacion.id, titulo: schema.ordenesFabricacion.numero })
      .from(schema.ordenesFabricacion).where(inArray(schema.ordenesFabricacion.id, idsOf)) : [],
  ])

  return filas.map((f) => ({
    ...f,
    titulo: ({ oportunidad: ops, contacto: cos, venta: ves, orden_fabricacion: ofs }[f.modelo]).find((r) => r.id === f.registroId)?.titulo ?? `#${f.registroId}`,
    href: RUTAS[f.modelo](f.registroId),
  }))
}

// ---------- Fechas (hora de Chile) ----------

const ZONA = 'America/Santiago'

/** Desfase de Chile respecto de UTC en esa fecha, en minutos (−180 o −240). */
function desfaseChile(fecha: Date): number {
  const texto = fecha.toLocaleString('en-US', { timeZone: ZONA, timeZoneName: 'longOffset' })
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(texto)
  if (!m) return -180
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]))
}

/** Convierte AAAA-MM-DD (queda a las 09:00) o AAAA-MM-DDTHH:MM, en hora de Chile, a Date. */
function leerFecha(valor: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(valor.trim())
  if (!m) return null
  const [, a, mes, d, h = '09', min = '00'] = m
  const utc = Date.UTC(Number(a), Number(mes) - 1, Number(d), Number(h), Number(min))
  if (Number.isNaN(utc)) return null
  return new Date(utc - desfaseChile(new Date(utc)) * 60_000)
}

/** Inicio y fin del día de hoy en Chile. */
function limitesHoy() {
  const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: ZONA })
  const inicio = leerFecha(`${hoy}T00:00`)!
  return { inicio, fin: new Date(inicio.getTime() + 24 * 3600_000) }
}
