'use server'

// Módulo Ventas del ERP (/ventas): listado, ficha, estados, factura del SII, abonos,
// adjuntos y ventas de ventanas cargadas desde el presupuesto PDF de WinPerfil.

import { and, asc, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { requireRol } from '@/app/actions/auth'
import { getDb, schema } from '@/lib/db'
import type { EstadoVenta, TipoVenta } from '@/lib/db/schema'
import { registrarMensaje } from '@/lib/chatter/seguimiento'
import { crearVenta, cambiarEstado } from '@/lib/ventas/servicio'
import { avisarVentaCrm } from '@/lib/ventas/crm'
import { buscarClientes, obtenerOCrearCliente } from '@/lib/ventas/clientes'
import { leerPresupuesto, textoDePdf, type PresupuestoWinperfil } from '@/lib/ventas/winperfil'
import { confirmarCotizacionOdoo } from '@/app/actions/cotizador/odoo'
import { ventasPropias } from '@/lib/ventas/modo'

const v = schema.ventas
const MAX_PDF = 15 * 1024 * 1024
const POR_PAGINA = 50

const ROLES_VER = ['vendedor'] as const

export async function listarVentasErp(f: { q?: string; tipo?: string; estado?: string; pagina?: number }) {
  await requireRol(...ROLES_VER)
  const filtros = []
  if (f.tipo && (schema.tipoVentaEnum.enumValues as readonly string[]).includes(f.tipo)) filtros.push(eq(v.tipo, f.tipo as TipoVenta))
  if (f.estado === 'abiertas') filtros.push(inArray(v.estado, ['confirmada', 'en_fabricacion', 'lista_entrega']))
  else if (f.estado === 'cotizaciones') filtros.push(inArray(v.estado, ['borrador', 'enviada']))
  else if (f.estado && (schema.estadoVentaEnum.enumValues as readonly string[]).includes(f.estado)) filtros.push(eq(v.estado, f.estado as EstadoVenta))
  if (f.q?.trim()) {
    const t = `%${f.q.trim()}%`
    filtros.push(or(ilike(v.numero, t), ilike(schema.contactos.nombre, t), ilike(v.obra, t), ilike(v.referenciaExterna, t), ilike(v.folioFactura, t))!)
  }
  const where = filtros.length ? and(...filtros) : undefined
  const pagina = Math.max(0, f.pagina ?? 0)
  const db = getDb()
  const [filas, [{ n }]] = await Promise.all([
    db.select({
      id: v.id, numero: v.numero, tipo: v.tipo, estado: v.estado, obra: v.obra, total: v.total, neto: v.neto,
      creadoEn: v.creadoEn, folioFactura: v.folioFactura, referenciaExterna: v.referenciaExterna,
      cliente: schema.contactos.nombre, vendedor: schema.usuarios.nombre,
      abonado: sql<string>`(select coalesce(sum(a.monto), 0) from venta_abonos a where a.venta_id = ${v.id})`,
    }).from(v)
      .innerJoin(schema.contactos, eq(schema.contactos.id, v.clienteId))
      .leftJoin(schema.usuarios, eq(schema.usuarios.id, v.vendedorId))
      .where(where).orderBy(desc(v.id)).limit(POR_PAGINA).offset(pagina * POR_PAGINA),
    db.select({ n: count() }).from(v).innerJoin(schema.contactos, eq(schema.contactos.id, v.clienteId)).where(where),
  ])
  return { filas, total: n, porPagina: POR_PAGINA }
}

export async function obtenerVenta(id: number) {
  await requireRol(...ROLES_VER)
  const db = getDb()
  const [venta] = await db.select({
    venta: v, cliente: schema.contactos, vendedor: schema.usuarios.nombre,
    oportunidad: schema.crmOportunidades.titulo,
  }).from(v)
    .innerJoin(schema.contactos, eq(schema.contactos.id, v.clienteId))
    .leftJoin(schema.usuarios, eq(schema.usuarios.id, v.vendedorId))
    .leftJoin(schema.crmOportunidades, eq(schema.crmOportunidades.id, v.oportunidadId))
    .where(eq(v.id, id)).limit(1)
  if (!venta) return null
  const [lineas, abonos, adjuntos] = await Promise.all([
    db.select().from(schema.ventaLineas).where(eq(schema.ventaLineas.ventaId, id)).orderBy(asc(schema.ventaLineas.secuencia), asc(schema.ventaLineas.id)),
    db.select().from(schema.ventaAbonos).where(eq(schema.ventaAbonos.ventaId, id)).orderBy(asc(schema.ventaAbonos.fecha), asc(schema.ventaAbonos.id)),
    db.select({ id: schema.ventaAdjuntos.id, nombre: schema.ventaAdjuntos.nombre, tamano: schema.ventaAdjuntos.tamano, creadoEn: schema.ventaAdjuntos.creadoEn })
      .from(schema.ventaAdjuntos).where(eq(schema.ventaAdjuntos.ventaId, id)).orderBy(asc(schema.ventaAdjuntos.id)),
  ])
  return { ...venta, lineas, abonos, adjuntos }
}

export async function contarVentasAbiertas(): Promise<number> {
  const [r] = await getDb().select({ n: count() }).from(v).where(inArray(v.estado, ['confirmada', 'en_fabricacion', 'lista_entrega']))
  return r?.n ?? 0
}

// ---------- Estados ----------

// Desde qué estados se puede pasar a cada uno (desde la ficha)
const TRANSICIONES: Partial<Record<EstadoVenta, EstadoVenta[]>> = {
  enviada: ['borrador'],
  confirmada: ['borrador', 'enviada'],
  lista_entrega: ['confirmada', 'en_fabricacion'],
  entregada: ['lista_entrega', 'confirmada', 'en_fabricacion'],
  cancelada: ['borrador', 'enviada', 'confirmada', 'en_fabricacion', 'lista_entrega'],
  borrador: ['cancelada'],
}

export async function cambiarEstadoVenta(id: number, estado: EstadoVenta): Promise<{ ok?: boolean; aviso?: string; error?: string }> {
  const user = await requireRol(...ROLES_VER)
  try {
    const [venta] = await getDb().select({ tipo: v.tipo, estado: v.estado }).from(v).where(eq(v.id, id)).limit(1)
    if (!venta) return { error: 'La venta no existe.' }
    let aviso: string | undefined
    // Las cotizaciones del cotizador se confirman como allá, para crear sus órdenes de fabricación
    if (estado === 'confirmada' && ['termopaneles', 'monoliticos', 'formas'].includes(venta.tipo)) {
      if (!ventasPropias()) return { error: 'Las ventas del cotizador se confirman en Odoo mientras MODO_VENTAS no sea propio.' }
      const r = await confirmarCotizacionOdoo(id)
      if (!r.exito) return { error: r.error }
      aviso = r.aviso
    } else {
      await cambiarEstado(id, estado, user.uid, TRANSICIONES[estado])
      await avisarVentaCrm(id)
    }
    revalidatePath(`/ventas/${id}`)
    return { ok: true, aviso }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'No se pudo cambiar el estado.' }
  }
}

export async function guardarFactura(id: number, folio: string, fecha: string): Promise<{ ok?: boolean; error?: string }> {
  const user = await requireRol(...ROLES_VER)
  const f = folio.trim()
  if (f && !/^\d{1,12}$/.test(f)) return { error: 'El folio debe ser un número.' }
  if (fecha && !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { error: 'Fecha no válida.' }
  const db = getDb()
  const [venta] = await db.select({ folio: v.folioFactura, estado: v.estado }).from(v).where(eq(v.id, id)).limit(1)
  if (!venta) return { error: 'La venta no existe.' }
  if (f && ['borrador', 'enviada', 'cancelada'].includes(venta.estado)) return { error: 'Solo se factura una venta confirmada.' }
  await db.transaction(async (tx) => {
    await tx.update(v).set({ folioFactura: f || null, fechaFactura: f ? (fecha || null) : null, actualizadoEn: new Date() }).where(eq(v.id, id))
    await registrarMensaje(tx, {
      modelo: 'venta', registroId: id, tipo: 'cambio', autorId: user.uid,
      cambios: [{ campo: 'folioFactura', etiqueta: 'Factura SII', valorAnterior: venta.folio ? `N° ${venta.folio}` : '—', valorNuevo: f ? `N° ${f}` : '—' }],
    })
  })
  revalidatePath(`/ventas/${id}`)
  return { ok: true }
}

// ---------- Abonos ----------

export async function agregarAbono(id: number, a: { fecha: string; monto: number; medio: string }): Promise<{ ok?: boolean; error?: string }> {
  const user = await requireRol(...ROLES_VER)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.fecha)) return { error: 'Fecha no válida.' }
  const monto = Math.round(Number(a.monto))
  if (!(monto > 0)) return { error: 'El monto debe ser mayor que cero.' }
  await getDb().transaction(async (tx) => {
    await tx.insert(schema.ventaAbonos).values({ ventaId: id, fecha: a.fecha, monto: String(monto), medio: a.medio.slice(0, 40) || 'Otro' })
    await registrarMensaje(tx, {
      modelo: 'venta', registroId: id, tipo: 'sistema', autorId: user.uid,
      cuerpo: `Abono de $${monto.toLocaleString('es-CL')} (${a.medio}) del ${a.fecha.split('-').reverse().join('-')}`,
    })
  })
  revalidatePath(`/ventas/${id}`)
  return { ok: true }
}

export async function quitarAbono(abonoId: number): Promise<{ ok?: boolean; error?: string }> {
  const user = await requireRol(...ROLES_VER)
  const db = getDb()
  const [a] = await db.select().from(schema.ventaAbonos).where(eq(schema.ventaAbonos.id, abonoId)).limit(1)
  if (!a) return { error: 'El abono no existe.' }
  await db.transaction(async (tx) => {
    await tx.delete(schema.ventaAbonos).where(eq(schema.ventaAbonos.id, abonoId))
    await registrarMensaje(tx, {
      modelo: 'venta', registroId: a.ventaId, tipo: 'sistema', autorId: user.uid,
      cuerpo: `Abono de $${Number(a.monto).toLocaleString('es-CL')} del ${a.fecha.split('-').reverse().join('-')} eliminado`,
    })
  })
  revalidatePath(`/ventas/${a.ventaId}`)
  return { ok: true }
}

// ---------- Adjuntos ----------

async function leerArchivo(fd: FormData, campo = 'archivo') {
  const archivo = fd.get(campo)
  if (!(archivo instanceof File) || archivo.size === 0) return { error: 'Elija un archivo.' } as const
  if (archivo.size > MAX_PDF) return { error: 'El archivo pesa más de 15 MB.' } as const
  const datos = Buffer.from(await archivo.arrayBuffer())
  return { archivo, datos } as const
}

export async function subirAdjunto(id: number, fd: FormData): Promise<{ ok?: boolean; error?: string }> {
  const user = await requireRol(...ROLES_VER)
  const r = await leerArchivo(fd)
  if ('error' in r) return { error: r.error }
  await getDb().transaction(async (tx) => {
    await tx.insert(schema.ventaAdjuntos).values({
      ventaId: id, nombre: r.archivo.name.slice(0, 200), tipoMime: r.archivo.type || 'application/octet-stream',
      tamano: r.archivo.size, contenido: r.datos, subidoPor: user.uid,
    })
    await registrarMensaje(tx, { modelo: 'venta', registroId: id, tipo: 'sistema', autorId: user.uid, cuerpo: `Adjunto ${r.archivo.name}` })
  })
  revalidatePath(`/ventas/${id}`)
  return { ok: true }
}

// ---------- Ventanas desde WinPerfil ----------

export interface LecturaWinperfil extends PresupuestoWinperfil {
  clientes: { id: number; nombre: string; rut: string | null }[]
  repetido: { id: number; numero: string } | null
}

/** Lee el presupuesto PDF para mostrarlo antes de crear la venta. */
export async function leerPdfWinperfil(fd: FormData): Promise<{ datos?: LecturaWinperfil; error?: string }> {
  await requireRol(...ROLES_VER)
  const r = await leerArchivo(fd)
  if ('error' in r) return { error: r.error }
  let p: PresupuestoWinperfil
  try {
    p = leerPresupuesto(await textoDePdf(new Uint8Array(r.datos)))
  } catch (e) {
    console.error('No se pudo leer el PDF de WinPerfil:', e)
    return { error: 'No se pudo leer el PDF. ¿Es el presupuesto de WinPerfil?' }
  }
  if (!p.ventanas.length) return { error: 'El PDF no tiene ventanas con precio. Suba el presupuesto (no el Listado de montaje).' }
  const clientes = p.cliente
    ? (await buscarClientes(p.cliente)).map((c) => ({ id: c.id, nombre: c.name, rut: c.vat || null }))
    : []
  const [repetido] = p.numero
    ? await getDb().select({ id: v.id, numero: v.numero }).from(v)
        .where(and(eq(v.referenciaExterna, `WinPerfil ${p.numero}`), sql`${v.estado} <> 'cancelada'`)).limit(1)
    : []
  return { datos: { ...p, clientes, repetido: repetido ?? null } }
}

/** Crea la venta de ventanas con las líneas y totales del presupuesto, y le adjunta el PDF. */
export async function crearVentaWinperfil(fd: FormData): Promise<{ id?: number; error?: string }> {
  const user = await requireRol(...ROLES_VER)
  const r = await leerArchivo(fd)
  if ('error' in r) return { error: r.error }
  const tipo = String(fd.get('tipo'))
  if (tipo !== 'ventanas_pvc' && tipo !== 'ventanas_aluminio') return { error: 'Elija si son ventanas de PVC o de aluminio.' }

  let p: PresupuestoWinperfil
  try {
    p = leerPresupuesto(await textoDePdf(new Uint8Array(r.datos)))
  } catch {
    return { error: 'No se pudo leer el PDF.' }
  }
  if (!p.ventanas.length) return { error: 'El PDF no tiene ventanas con precio.' }

  let clienteId = Number(fd.get('contactoId')) || null
  const nombreNuevo = String(fd.get('clienteTexto') ?? '').trim()
  if (!clienteId) {
    if (!nombreNuevo) return { error: 'Elija o escriba el cliente.' }
    clienteId = await obtenerOCrearCliente({ name: nombreNuevo, vat: String(fd.get('rut') ?? '').trim() || undefined })
  }
  const oportunidadId = Number(fd.get('oportunidadId')) || null

  const lineas = p.ventanas.map((w) => ({
    name: [
      `[V${w.posicion}] ${w.descripcion}`,
      w.fabricante && `Fabricante: ${w.fabricante}`, w.serie && `Serie: ${w.serie}`, w.color && `Color: ${w.color}`,
      w.medida && `Medida: ${w.medida}`, w.superficie && `Vidrios: ${w.superficie}`,
    ].filter(Boolean).join(' | '),
    product_uom_qty: w.cantidad, price_unit: w.valorNeto,
  }))
  const detalles: unknown[] = p.ventanas.map((w) => ({ ...w, origen: 'winperfil' }))
  if (p.descuento && p.descuento > 0) {
    lineas.push({ name: 'Descuento del presupuesto', product_uom_qty: 1, price_unit: -p.descuento })
    detalles.push({ descuento: p.descuento })
  }

  const obra = String(fd.get('obra') ?? '').trim() || p.obra
  const venta = await crearVenta({
    tipo, clienteId, vendedorId: user.uid, oportunidadId, obra,
    fechaEntrega: String(fd.get('fechaEntrega') ?? '').trim() || null,
    referenciaExterna: p.numero ? `WinPerfil ${p.numero}` : 'WinPerfil',
    lineas, detalles,
  }, user.uid)

  await getDb().insert(schema.ventaAdjuntos).values({
    ventaId: venta.id, nombre: r.archivo.name.slice(0, 200), tipoMime: 'application/pdf',
    tamano: r.archivo.size, contenido: r.datos, subidoPor: user.uid,
  })
  if (oportunidadId) await avisarVentaCrm(venta.id)
  revalidatePath('/ventas')
  return { id: venta.id }
}
