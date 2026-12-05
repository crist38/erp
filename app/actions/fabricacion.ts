'use server'

// Módulo Fabricación del ERP (/fabricacion): órdenes de fabricación propias, tablero por taller,
// talleres y operarios, y creación de órdenes desde el Listado de montaje de WinPerfil.

import { and, asc, count, desc, eq, ilike, inArray, or } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { requireRol } from '@/app/actions/auth'
import { getDb, schema } from '@/lib/db'
import type { EstadoOf, TipoOf } from '@/lib/db/schema'
import { registrarMensaje } from '@/lib/chatter/seguimiento'
import { leerListadoMontaje, type ListadoMontaje } from '@/lib/fabricacion/listado'
import {
  cancelarOf, crearOrdenes, ErrorFabricacion, iniciarOt, minutosTrabajados, pausarOt, planVentana, terminarOt,
} from '@/lib/fabricacion/servicio'
import { cambiarEstado } from '@/lib/ventas/servicio'
import { modoFabricacion } from '@/lib/ventas/modo'

const of = schema.ordenesFabricacion
const ot = schema.ordenesTrabajo
const POR_PAGINA = 50
const MAX_PDF = 15 * 1024 * 1024

const mensaje = (e: unknown) => (e instanceof Error ? e.message : 'Error desconocido')

// ---------- Lectura ----------

export async function listarOfs(f: { q?: string; tipo?: string; estado?: string; pagina?: number }) {
  await requireRol('taller', 'bodega', 'vendedor')
  const filtros = []
  if (f.tipo && (schema.tipoOfEnum.enumValues as readonly string[]).includes(f.tipo)) filtros.push(eq(of.tipo, f.tipo as TipoOf))
  if (!f.estado || f.estado === 'abiertas') filtros.push(inArray(of.estado, ['confirmada', 'en_curso']))
  else if ((schema.estadoOfEnum.enumValues as readonly string[]).includes(f.estado)) filtros.push(eq(of.estado, f.estado as EstadoOf))
  if (f.q?.trim()) {
    const t = `%${f.q.trim()}%`
    filtros.push(or(ilike(of.numero, t), ilike(of.descripcion, t), ilike(of.cliente, t), ilike(schema.ventas.numero, t))!)
  }
  const where = filtros.length ? and(...filtros) : undefined
  const pagina = Math.max(0, f.pagina ?? 0)
  const db = getDb()
  const [filas, [{ n }]] = await Promise.all([
    db.select({
      id: of.id, numero: of.numero, tipo: of.tipo, estado: of.estado, posicion: of.posicion, descripcion: of.descripcion,
      cliente: of.cliente, cantidad: of.cantidad, creadoEn: of.creadoEn, ventaId: of.ventaId, ventaNumero: schema.ventas.numero,
    }).from(of).leftJoin(schema.ventas, eq(schema.ventas.id, of.ventaId)).where(where)
      .orderBy(desc(of.id)).limit(POR_PAGINA).offset(pagina * POR_PAGINA),
    db.select({ n: count() }).from(of).leftJoin(schema.ventas, eq(schema.ventas.id, of.ventaId)).where(where),
  ])
  // Avance: OTs terminadas / total y taller actual
  const ids = filas.map((x) => x.id)
  const ots = ids.length
    ? await db.select({ ofId: ot.ofId, estado: ot.estado, secuencia: ot.secuencia, taller: schema.talleres.nombre })
      .from(ot).innerJoin(schema.talleres, eq(schema.talleres.id, ot.tallerId)).where(inArray(ot.ofId, ids)).orderBy(asc(ot.secuencia))
    : []
  return {
    total: n, porPagina: POR_PAGINA,
    filas: filas.map((x) => {
      const mias = ots.filter((o) => o.ofId === x.id && o.estado !== 'cancelada')
      const actual = mias.find((o) => o.estado === 'en_curso' || o.estado === 'pausada') ?? mias.find((o) => o.estado === 'lista')
      return { ...x, hechas: mias.filter((o) => o.estado === 'terminada').length, totalOts: mias.length, tallerActual: actual?.taller ?? null }
    }),
  }
}

export async function obtenerOf(id: number) {
  await requireRol('taller', 'bodega', 'vendedor')
  const db = getDb()
  const [o] = await db.select().from(of).where(eq(of.id, id)).limit(1)
  if (!o) return null
  const [venta, ots, componentes, mermas] = await Promise.all([
    o.ventaId ? db.select({ id: schema.ventas.id, numero: schema.ventas.numero, estado: schema.ventas.estado }).from(schema.ventas).where(eq(schema.ventas.id, o.ventaId)).then((r) => r[0] ?? null) : null,
    db.select({
      id: ot.id, nombre: ot.nombre, estado: ot.estado, secuencia: ot.secuencia, cantidad: ot.cantidad, cantidadHecha: ot.cantidadHecha,
      duracionPrevista: ot.duracionPrevista, iniciadaEn: ot.iniciadaEn, terminadaEn: ot.terminadaEn,
      taller: schema.talleres.nombre, terminadaPor: schema.usuarios.nombre,
    }).from(ot).innerJoin(schema.talleres, eq(schema.talleres.id, ot.tallerId))
      .leftJoin(schema.usuarios, eq(schema.usuarios.id, ot.terminadaPor))
      .where(eq(ot.ofId, id)).orderBy(asc(ot.secuencia), asc(ot.id)),
    db.select({
      id: schema.ofComponentes.id, codigo: schema.ofComponentes.codigo, descripcion: schema.ofComponentes.descripcion,
      cantidad: schema.ofComponentes.cantidad, unidad: schema.ofComponentes.unidad, nota: schema.ofComponentes.nota,
      productoId: schema.ofComponentes.productoId, productoNombre: schema.productos.nombre,
    }).from(schema.ofComponentes).leftJoin(schema.productos, eq(schema.productos.id, schema.ofComponentes.productoId))
      .where(eq(schema.ofComponentes.ofId, id)).orderBy(asc(schema.ofComponentes.secuencia)),
    db.select({
      id: schema.ofMermas.id, descripcion: schema.ofMermas.descripcion, cantidad: schema.ofMermas.cantidad, unidad: schema.ofMermas.unidad,
      creadoEn: schema.ofMermas.creadoEn, usuario: schema.usuarios.nombre,
    }).from(schema.ofMermas).leftJoin(schema.usuarios, eq(schema.usuarios.id, schema.ofMermas.usuarioId))
      .where(eq(schema.ofMermas.ofId, id)).orderBy(asc(schema.ofMermas.id)),
  ])
  const tiempos = await minutosTrabajados(ots.map((x) => x.id))
  return {
    ...o, venta, componentes, mermas,
    ots: ots.map((x) => ({ ...x, minutos: Math.round(tiempos.get(x.id)?.minutos ?? 0), trabajando: (tiempos.get(x.id)?.trabajando.length ?? 0) > 0 })),
  }
}

/** OTs abiertas de cada taller activo, en el orden en que se crearon. */
export async function tableroTalleres() {
  await requireRol('taller', 'bodega', 'vendedor')
  const db = getDb()
  const [talleres, ots] = await Promise.all([
    db.select().from(schema.talleres).where(eq(schema.talleres.activo, true)).orderBy(asc(schema.talleres.secuencia)),
    db.select({
      id: ot.id, tallerId: ot.tallerId, nombre: ot.nombre, estado: ot.estado, ofId: ot.ofId, ofNumero: of.numero,
      ventaNumero: schema.ventas.numero, cantidad: ot.cantidad,
    }).from(ot).innerJoin(of, eq(of.id, ot.ofId)).leftJoin(schema.ventas, eq(schema.ventas.id, of.ventaId))
      .where(inArray(ot.estado, ['lista', 'en_curso', 'pausada', 'espera'])).orderBy(asc(ot.id)).limit(1000),
  ])
  return talleres.map((t) => ({ ...t, ots: ots.filter((o) => o.tallerId === t.id) }))
}

export async function ofsDeVenta(ventaId: number) {
  await requireRol('vendedor', 'taller', 'bodega')
  return getDb().select({ id: of.id, numero: of.numero, tipo: of.tipo, estado: of.estado, posicion: of.posicion, descripcion: of.descripcion })
    .from(of).where(eq(of.ventaId, ventaId)).orderBy(asc(of.id))
}

// ---------- Acciones ----------

export async function accionOt(otId: number, accion: 'iniciar' | 'pausar' | 'terminar', cantidad?: number): Promise<{ ok?: boolean; error?: string }> {
  const user = await requireRol('taller')
  try {
    if (accion === 'iniciar') await iniciarOt(otId, user.uid)
    else if (accion === 'pausar') await pausarOt(otId, user.uid)
    else await terminarOt(otId, user.uid, cantidad)
  } catch (e) {
    if (!(e instanceof ErrorFabricacion)) console.error('Error en la orden de trabajo:', e)
    return { error: mensaje(e) }
  }
  const [x] = await getDb().select({ ofId: ot.ofId }).from(ot).where(eq(ot.id, otId))
  if (x) revalidatePath(`/fabricacion/${x.ofId}`)
  revalidatePath('/fabricacion')
  return { ok: true }
}

export async function cancelarOrden(id: number): Promise<{ ok?: boolean; error?: string }> {
  const user = await requireRol()
  try {
    await cancelarOf(id)
    await getDb().transaction((tx) => registrarMensaje(tx, { modelo: 'orden_fabricacion', registroId: id, tipo: 'sistema', autorId: user.uid, cuerpo: 'Orden cancelada' }))
  } catch (e) {
    return { error: mensaje(e) }
  }
  revalidatePath(`/fabricacion/${id}`)
  return { ok: true }
}

// ---------- Listado de montaje (WinPerfil) ----------

export interface LecturaListado extends Omit<ListadoMontaje, 'ventanas'> {
  adjuntoId: number
  ventanas: {
    posicion: string; descripcion: string; serie: string | null; color: string | null; medida: string | null; cantidad: number
    perfiles: number; accesorios: number; termopaneles: string[]; horas: number | null
  }[]
}

async function ventaVentanas(ventaId: number) {
  const [v] = await getDb().select().from(schema.ventas).where(eq(schema.ventas.id, ventaId)).limit(1)
  if (!v) throw new Error('Venta no encontrada.')
  if (v.tipo !== 'ventanas_pvc' && v.tipo !== 'ventanas_aluminio') throw new Error('El Listado de montaje es para ventas de ventanas PVC o aluminio.')
  return v
}

/** Guarda el Listado como adjunto de la venta y lo lee para mostrarlo antes de crear las órdenes. */
export async function leerListadoVenta(ventaId: number, fd: FormData): Promise<{ datos?: LecturaListado; error?: string }> {
  const user = await requireRol('vendedor')
  const archivo = fd.get('archivo')
  if (!(archivo instanceof File) || archivo.size === 0) return { error: 'Elija el PDF del Listado de montaje.' }
  if (archivo.size > MAX_PDF) return { error: 'El archivo pesa más de 15 MB.' }
  try {
    const v = await ventaVentanas(ventaId)
    const datos = Buffer.from(await archivo.arrayBuffer())
    const listado = await leerListadoMontaje(new Uint8Array(datos))
    if (!listado.ventanas.length) return { error: listado.avisos[0] ?? 'No se encontraron ventanas en el PDF.' }
    // Avisar si el Listado parece de otro cliente o de otra línea
    const [c] = await getDb().select({ nombre: schema.contactos.nombre }).from(schema.contactos).where(eq(schema.contactos.id, v.clienteId))
    const normal = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
    if (listado.cliente && c && !normal(c.nombre).includes(normal(listado.cliente)) && !normal(listado.cliente).includes(normal(c.nombre))) {
      listado.avisos.unshift(`El Listado es del cliente ${listado.cliente} y la venta es de ${c.nombre}. Revise que sea el PDF correcto.`)
    }
    const lineaVenta = v.tipo === 'ventanas_aluminio' ? 'aluminio' : 'pvc'
    if (listado.linea && listado.linea !== lineaVenta) {
      listado.avisos.unshift(`El Listado parece de ventanas de ${listado.linea === 'pvc' ? 'PVC' : 'aluminio'} y la venta es de ${lineaVenta === 'pvc' ? 'PVC' : 'aluminio'}: las órdenes irán a los talleres de ${lineaVenta === 'pvc' ? 'PVC' : 'aluminio'}.`)
    }
    const [adj] = await getDb().insert(schema.ventaAdjuntos).values({
      ventaId, nombre: archivo.name.slice(0, 200), tipoMime: archivo.type || 'application/pdf', tamano: archivo.size, contenido: datos, subidoPor: user.uid,
    }).returning({ id: schema.ventaAdjuntos.id })
    return { datos: resumenListado(listado, adj.id) }
  } catch (e) {
    console.error('Error al leer el Listado de montaje:', e)
    return { error: `No se pudo leer el PDF: ${mensaje(e)}` }
  }
}

function resumenListado(l: ListadoMontaje, adjuntoId: number): LecturaListado {
  const { ventanas, ...resto } = l
  return {
    ...resto, adjuntoId,
    ventanas: ventanas.map((v) => ({
      posicion: v.posicion, descripcion: v.descripcion, serie: v.serie, color: v.color, medida: v.medida, cantidad: v.cantidad,
      perfiles: v.materiales.filter((m) => m.seccion === 'perfiles').length,
      accesorios: v.materiales.filter((m) => m.seccion === 'accesorios').length,
      termopaneles: v.termopaneles.map((t) => `${t.cantidad} × ${t.composicion} ${t.ancho} x ${t.alto} mm`),
      horas: v.horasFabricacion,
    })),
  }
}

/** Crea las órdenes de fabricación de cada ventana del Listado (y de sus termopaneles). */
export async function crearOrdenesListado(ventaId: number, adjuntoId: number): Promise<{ creadas?: number; error?: string }> {
  const user = await requireRol('vendedor')
  if (modoFabricacion() !== 'propio') return { error: 'Las órdenes propias requieren MODO_FABRICACION=propio en el servidor.' }
  try {
    const v = await ventaVentanas(ventaId)
    if (!['confirmada', 'en_fabricacion'].includes(v.estado)) return { error: 'Confirme la venta antes de enviarla a fabricación.' }
    const db = getDb()
    const [adj] = await db.select().from(schema.ventaAdjuntos)
      .where(and(eq(schema.ventaAdjuntos.id, adjuntoId), eq(schema.ventaAdjuntos.ventaId, ventaId))).limit(1)
    if (!adj) return { error: 'No se encontró el PDF del Listado.' }
    const listado = await leerListadoMontaje(new Uint8Array(adj.contenido))
    const [c] = await db.select({ nombre: schema.contactos.nombre }).from(schema.contactos).where(eq(schema.contactos.id, v.clienteId))
    const cliente = c?.nombre ?? listado.cliente ?? ''
    const linea = v.tipo === 'ventanas_aluminio' ? 'aluminio' : 'pvc'
    const planes = listado.ventanas.flatMap((w) => planVentana(w, linea, cliente))
    const creadas = await crearOrdenes({ planes, ventaId, cliente, usuarioId: user.uid })
    await db.transaction((tx) => registrarMensaje(tx, {
      modelo: 'venta', registroId: ventaId, tipo: 'sistema', autorId: user.uid,
      cuerpo: `Enviada a fabricación desde el Listado de montaje ${listado.numero ?? adj.nombre}: ${creadas.length} órdenes (${creadas[0]?.numero} a ${creadas.at(-1)?.numero})`,
    }))
    if (v.estado === 'confirmada') await cambiarEstado(ventaId, 'en_fabricacion', user.uid, ['confirmada'])
    revalidatePath(`/ventas/${ventaId}`)
    return { creadas: creadas.length }
  } catch (e) {
    console.error('Error al crear las órdenes del Listado:', e)
    return { error: mensaje(e) }
  }
}

// ---------- Talleres y operarios ----------

export async function listarTalleresAdmin() {
  await requireRol()
  const db = getDb()
  const [talleres, asignados, operarios] = await Promise.all([
    db.select().from(schema.talleres).orderBy(asc(schema.talleres.secuencia)),
    db.select().from(schema.operariosTalleres),
    db.select({ id: schema.usuarios.id, nombre: schema.usuarios.nombre, rol: schema.usuarios.rol }).from(schema.usuarios)
      .where(and(eq(schema.usuarios.activo, true), inArray(schema.usuarios.rol, ['taller', 'administracion']))).orderBy(asc(schema.usuarios.nombre)),
  ])
  return { talleres, operarios: operarios.map((o) => ({ ...o, talleres: asignados.filter((a) => a.usuarioId === o.id).map((a) => a.tallerId) })) }
}

export async function guardarTalleresOperario(usuarioId: number, tallerIds: number[]): Promise<{ ok?: boolean; error?: string }> {
  await requireRol()
  await getDb().transaction(async (tx) => {
    await tx.delete(schema.operariosTalleres).where(eq(schema.operariosTalleres.usuarioId, usuarioId))
    if (tallerIds.length) await tx.insert(schema.operariosTalleres).values(tallerIds.map((tallerId) => ({ usuarioId, tallerId })))
  })
  revalidatePath('/fabricacion/talleres')
  return { ok: true }
}

export async function activarTaller(id: number, activo: boolean): Promise<{ ok?: boolean }> {
  await requireRol()
  await getDb().update(schema.talleres).set({ activo }).where(eq(schema.talleres.id, id))
  revalidatePath('/fabricacion/talleres')
  return { ok: true }
}

export async function contarOtsAbiertas(): Promise<number> {
  const [{ n }] = await getDb().select({ n: count() }).from(ot).where(inArray(ot.estado, ['lista', 'en_curso', 'pausada']))
  return n
}

