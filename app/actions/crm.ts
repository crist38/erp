'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { and, asc, desc, eq, ilike, inArray, ne, or, sql, type SQL } from 'drizzle-orm'
import { getDb, schema } from '@/lib/db'
import type { CrmOportunidad, Origen, TipoTrabajo } from '@/lib/db/schema'
import { origenEnum, tipoTrabajoEnum } from '@/lib/db/schema'
import { requireRol } from '@/app/actions/auth'
import { ordenEntre } from '@/lib/crm/orden'
import { compararCampos, registrarMensaje } from '@/lib/chatter/seguimiento'
import { clp } from '@/lib/formato'

const o = schema.crmOportunidades

// ---------- Tablero ----------

export interface Tarjeta {
  id: number
  titulo: string
  etapaId: number
  orden: number
  estado: 'abierta' | 'ganada' | 'perdida'
  tipo: 'lead' | 'oportunidad'
  cliente: string | null
  ingreso: number
  prioridad: number
  tipoTrabajo: TipoTrabajo | null
  vendedor: { id: number; nombre: string } | null
  etiquetas: { nombre: string; color: number }[]
}

export interface EtapaTablero {
  id: number
  nombre: string
  probabilidad: number
  esGanada: boolean
  plegada: boolean
}

/** Etapas activas y oportunidades abiertas o ganadas para el Kanban. */
export async function obtenerTablero(filtro: { q?: string; vendedorId?: number }) {
  await requireRol('vendedor')
  const db = getDb()

  const filtros: SQL[] = [eq(o.activo, true), ne(o.estado, 'perdida')]
  const texto = filtro.q?.trim()
  if (texto) {
    const patron = `%${texto}%`
    filtros.push(or(
      ilike(o.titulo, patron),
      ilike(o.nombreContacto, patron),
      ilike(o.empresaNombre, patron),
      ilike(schema.contactos.nombre, patron),
    )!)
  }
  if (filtro.vendedorId) filtros.push(eq(o.vendedorId, filtro.vendedorId))

  const [etapas, filas] = await Promise.all([
    db.select({
      id: schema.crmEtapas.id,
      nombre: schema.crmEtapas.nombre,
      probabilidad: schema.crmEtapas.probabilidad,
      esGanada: schema.crmEtapas.esGanada,
      plegada: schema.crmEtapas.plegada,
    }).from(schema.crmEtapas)
      .where(eq(schema.crmEtapas.activa, true))
      .orderBy(asc(schema.crmEtapas.secuencia), asc(schema.crmEtapas.id)),
    db.select({
      id: o.id,
      titulo: o.titulo,
      etapaId: o.etapaId,
      orden: o.orden,
      estado: o.estado,
      tipo: o.tipo,
      ingreso: o.ingresoEsperado,
      prioridad: o.prioridad,
      tipoTrabajo: o.tipoTrabajo,
      contactoNombre: schema.contactos.nombre,
      nombreContacto: o.nombreContacto,
      empresaNombre: o.empresaNombre,
      vendedorId: schema.usuarios.id,
      vendedorNombre: schema.usuarios.nombre,
    }).from(o)
      .leftJoin(schema.contactos, eq(schema.contactos.id, o.contactoId))
      .leftJoin(schema.usuarios, eq(schema.usuarios.id, o.vendedorId))
      .where(and(...filtros))
      .orderBy(asc(o.orden), asc(o.id))
      .limit(2000),
  ])

  const ids = filas.map((f) => f.id)
  const etiquetas = ids.length
    ? await db.select({
      oportunidadId: schema.crmOportunidadEtiquetas.oportunidadId,
      nombre: schema.crmEtiquetas.nombre,
      color: schema.crmEtiquetas.color,
    }).from(schema.crmOportunidadEtiquetas)
      .innerJoin(schema.crmEtiquetas, eq(schema.crmEtiquetas.id, schema.crmOportunidadEtiquetas.etiquetaId))
      .where(inArray(schema.crmOportunidadEtiquetas.oportunidadId, ids))
    : []

  const tarjetas: Tarjeta[] = filas.map((f) => ({
    id: f.id,
    titulo: f.titulo,
    etapaId: f.etapaId,
    orden: f.orden,
    estado: f.estado,
    tipo: f.tipo,
    cliente: f.contactoNombre ?? f.empresaNombre ?? f.nombreContacto,
    ingreso: Number(f.ingreso),
    prioridad: f.prioridad,
    tipoTrabajo: f.tipoTrabajo,
    vendedor: f.vendedorId ? { id: f.vendedorId, nombre: f.vendedorNombre! } : null,
    etiquetas: etiquetas.filter((e) => e.oportunidadId === f.id).map(({ nombre, color }) => ({ nombre, color })),
  }))

  return { etapas: etapas as EtapaTablero[], tarjetas }
}

// ---------- Mover en el Kanban ----------

/** Renumera las tarjetas de una columna (1, 2, 3...) cuando ya no caben decimales entre dos. */
async function renumerarColumna(etapaId: number) {
  await getDb().execute(sql`
    update crm_oportunidades c set orden = n.pos
    from (select id, row_number() over (order by orden, id) as pos
          from crm_oportunidades where etapa_id = ${etapaId}) n
    where c.id = n.id`)
}

async function ordenDe(id: number | null): Promise<number | null> {
  if (!id) return null
  const [fila] = await getDb().select({ orden: o.orden }).from(o).where(eq(o.id, id)).limit(1)
  return fila?.orden ?? null
}

/**
 * Mueve una oportunidad a una etapa y la deja entre `anteriorId` y `siguienteId`
 * (las tarjetas que quedan arriba y abajo; null = borde de la columna).
 * Al cambiar de etapa ajusta la probabilidad y el estado ganada/abierta, y lo registra en el historial.
 */
export async function moverOportunidad(id: number, etapaId: number, anteriorId: number | null, siguienteId: number | null) {
  const usuario = await requireRol('vendedor')
  const db = getDb()

  const [actual] = await db.select().from(o).where(eq(o.id, id)).limit(1)
  if (!actual) throw new Error('La oportunidad ya no existe.')
  const [etapa] = await db.select().from(schema.crmEtapas).where(eq(schema.crmEtapas.id, etapaId)).limit(1)
  if (!etapa) throw new Error('La etapa ya no existe.')

  let orden = ordenEntre(await ordenDe(anteriorId), await ordenDe(siguienteId))
  if (orden === null) {
    await renumerarColumna(etapaId)
    orden = ordenEntre(await ordenDe(anteriorId), await ordenDe(siguienteId)) ?? 0
  }

  const cambios: Partial<CrmOportunidad> = { orden, actualizadoEn: new Date() }
  if (actual.etapaId !== etapaId) {
    cambios.etapaId = etapaId
    if (etapa.esGanada) {
      Object.assign(cambios, { estado: 'ganada', probabilidad: 100, cerradaEn: new Date() })
    } else {
      Object.assign(cambios, { probabilidad: etapa.probabilidad })
      if (actual.estado === 'ganada') Object.assign(cambios, { estado: 'abierta', cerradaEn: null })
    }
  }

  await db.transaction(async (tx) => {
    await tx.update(o).set(cambios).where(eq(o.id, id))
    if (cambios.etapaId) {
      await registrarMensaje(tx, {
        modelo: 'oportunidad', registroId: id, tipo: 'cambio', autorId: usuario.uid,
        cambios: await cambiosLegibles(actual, cambios),
      })
    }
  })
  revalidatePath('/crm')
}

// ---------- Crear ----------

export interface ResultadoCrear {
  error?: string
  tarjeta?: Tarjeta
}

/** Alta rápida desde la parte superior de una columna del Kanban. */
export async function crearRapido(etapaId: number, datos: {
  titulo: string
  contactoId: number | null
  cliente: string
  ingreso: string
}): Promise<ResultadoCrear> {
  const usuario = await requireRol('vendedor')
  const titulo = datos.titulo.trim()
  if (!titulo) return { error: 'Escribe un título.' }
  const ingreso = leerMonto(datos.ingreso)
  if (ingreso === null) return { error: 'El monto no es válido.' }

  const db = getDb()
  const [etapa] = await db.select().from(schema.crmEtapas).where(eq(schema.crmEtapas.id, etapaId)).limit(1)
  if (!etapa) return { error: 'La etapa ya no existe.' }

  // Queda arriba de la columna
  const [primera] = await db.select({ orden: o.orden }).from(o)
    .where(eq(o.etapaId, etapaId)).orderBy(asc(o.orden)).limit(1)
  const contactoId = datos.contactoId || null
  const cliente = datos.cliente.trim() || null

  const nueva = await db.transaction(async (tx) => {
    const [fila] = await tx.insert(o).values({
      titulo,
      etapaId,
      orden: (primera?.orden ?? 1) - 1,
      contactoId,
      nombreContacto: contactoId ? null : cliente,
      tipo: contactoId ? 'oportunidad' : 'lead',
      ingresoEsperado: String(ingreso),
      probabilidad: etapa.probabilidad,
      estado: etapa.esGanada ? 'ganada' : 'abierta',
      cerradaEn: etapa.esGanada ? new Date() : null,
      vendedorId: usuario.uid,
    }).returning()
    await registrarMensaje(tx, {
      modelo: 'oportunidad', registroId: fila.id, tipo: 'sistema', autorId: usuario.uid, cuerpo: 'Oportunidad creada',
    })
    return fila
  })

  let nombreCliente = cliente
  if (contactoId) {
    const [c] = await db.select({ nombre: schema.contactos.nombre }).from(schema.contactos)
      .where(eq(schema.contactos.id, contactoId)).limit(1)
    nombreCliente = c?.nombre ?? null
  }
  revalidatePath('/crm')
  return {
    tarjeta: {
      id: nueva.id, titulo: nueva.titulo, etapaId, orden: nueva.orden, estado: nueva.estado, tipo: nueva.tipo,
      cliente: nombreCliente, ingreso, prioridad: 0, tipoTrabajo: null,
      vendedor: { id: usuario.uid, nombre: usuario.nombre }, etiquetas: [],
    },
  }
}

// ---------- Ganar, perder, prioridad ----------

/** Marca como ganada y la mueve a la etapa de ganadas, si existe. */
export async function marcarGanada(id: number) {
  const usuario = await requireRol('vendedor')
  const db = getDb()
  const [actual] = await db.select().from(o).where(eq(o.id, id)).limit(1)
  if (!actual) throw new Error('La oportunidad ya no existe.')
  const [ganada] = await db.select().from(schema.crmEtapas)
    .where(and(eq(schema.crmEtapas.esGanada, true), eq(schema.crmEtapas.activa, true)))
    .orderBy(asc(schema.crmEtapas.secuencia)).limit(1)

  const cambios: Partial<CrmOportunidad> = {
    estado: 'ganada', probabilidad: 100, cerradaEn: new Date(), actualizadoEn: new Date(),
  }
  if (ganada && ganada.id !== actual.etapaId) {
    const [primera] = await db.select({ orden: o.orden }).from(o)
      .where(eq(o.etapaId, ganada.id)).orderBy(asc(o.orden)).limit(1)
    Object.assign(cambios, { etapaId: ganada.id, orden: (primera?.orden ?? 1) - 1 })
  }
  await db.transaction(async (tx) => {
    await tx.update(o).set(cambios).where(eq(o.id, id))
    await registrarMensaje(tx, {
      modelo: 'oportunidad', registroId: id, tipo: 'cambio', autorId: usuario.uid,
      cambios: await cambiosLegibles(actual, cambios),
    })
  })
  revalidatePath('/crm')
}

/** Marca como perdida con su motivo; sale del tablero. */
export async function marcarPerdida(id: number, motivoId: number | null, comentario: string) {
  const usuario = await requireRol('vendedor')
  const db = getDb()
  const [actual] = await db.select().from(o).where(eq(o.id, id)).limit(1)
  if (!actual) throw new Error('La oportunidad ya no existe.')
  const cambios: Partial<CrmOportunidad> = {
    estado: 'perdida', probabilidad: 0, motivoPerdidaId: motivoId || null, cerradaEn: new Date(), actualizadoEn: new Date(),
  }
  await db.transaction(async (tx) => {
    await tx.update(o).set(cambios).where(eq(o.id, id))
    await registrarMensaje(tx, {
      modelo: 'oportunidad', registroId: id, tipo: 'cambio', autorId: usuario.uid,
      cuerpo: comentario.trim() || null,
      cambios: await cambiosLegibles(actual, cambios),
    })
  })
  revalidatePath('/crm')
}

/** Vuelve a abrir una oportunidad ganada o perdida. */
export async function reabrir(id: number) {
  const usuario = await requireRol('vendedor')
  const db = getDb()
  const [actual] = await db.select().from(o).where(eq(o.id, id)).limit(1)
  if (!actual) throw new Error('La oportunidad ya no existe.')
  const [etapa] = await db.select().from(schema.crmEtapas).where(eq(schema.crmEtapas.id, actual.etapaId)).limit(1)
  const cambios: Partial<CrmOportunidad> = {
    estado: 'abierta', cerradaEn: null, motivoPerdidaId: null, actualizadoEn: new Date(),
    probabilidad: etapa && !etapa.esGanada ? etapa.probabilidad : actual.probabilidad,
  }
  await db.transaction(async (tx) => {
    await tx.update(o).set(cambios).where(eq(o.id, id))
    await registrarMensaje(tx, {
      modelo: 'oportunidad', registroId: id, tipo: 'cambio', autorId: usuario.uid,
      cambios: await cambiosLegibles(actual, cambios),
    })
  })
  revalidatePath('/crm')
}

export async function cambiarPrioridad(id: number, prioridad: number) {
  await requireRol('vendedor')
  const valor = Math.max(0, Math.min(3, Math.round(prioridad)))
  await getDb().update(o).set({ prioridad: valor, actualizadoEn: new Date() }).where(eq(o.id, id))
  revalidatePath('/crm')
}

// ---------- Ficha ----------

export async function obtenerOportunidad(id: number) {
  await requireRol('vendedor')
  const db = getDb()
  const [fila] = await db.select({ oportunidad: o, contactoNombre: schema.contactos.nombre })
    .from(o).leftJoin(schema.contactos, eq(schema.contactos.id, o.contactoId))
    .where(eq(o.id, id)).limit(1)
  if (!fila) return null
  return { ...fila.oportunidad, contactoNombre: fila.contactoNombre }
}

/** Datos para los selectores del formulario: etapas, vendedores y motivos de pérdida. */
export async function opcionesCrm() {
  await requireRol('vendedor')
  const db = getDb()
  const [etapas, vendedores, motivos] = await Promise.all([
    db.select({ id: schema.crmEtapas.id, nombre: schema.crmEtapas.nombre }).from(schema.crmEtapas)
      .where(eq(schema.crmEtapas.activa, true)).orderBy(asc(schema.crmEtapas.secuencia)),
    db.select({ id: schema.usuarios.id, nombre: schema.usuarios.nombre }).from(schema.usuarios)
      .where(and(eq(schema.usuarios.activo, true), inArray(schema.usuarios.rol, ['vendedor', 'administracion'])))
      .orderBy(asc(schema.usuarios.nombre)),
    db.select({ id: schema.crmMotivosPerdida.id, nombre: schema.crmMotivosPerdida.nombre }).from(schema.crmMotivosPerdida)
      .where(eq(schema.crmMotivosPerdida.activo, true)).orderBy(asc(schema.crmMotivosPerdida.nombre)),
  ])
  return { etapas, vendedores, motivos }
}

/** Historial de la oportunidad, del más nuevo al más antiguo, con los cambios de cada mensaje. */
export async function historialOportunidad(id: number) {
  await requireRol('vendedor')
  const db = getDb()
  const mensajes = await db.select({
    id: schema.mensajes.id,
    tipo: schema.mensajes.tipo,
    cuerpo: schema.mensajes.cuerpo,
    creadoEn: schema.mensajes.creadoEn,
    autor: schema.usuarios.nombre,
  }).from(schema.mensajes)
    .leftJoin(schema.usuarios, eq(schema.usuarios.id, schema.mensajes.autorId))
    .where(and(eq(schema.mensajes.modelo, 'oportunidad'), eq(schema.mensajes.registroId, id)))
    .orderBy(desc(schema.mensajes.creadoEn), desc(schema.mensajes.id))
    .limit(200)
  const ids = mensajes.map((m) => m.id)
  const cambios = ids.length
    ? await db.select().from(schema.mensajeCambios).where(inArray(schema.mensajeCambios.mensajeId, ids))
    : []
  return mensajes.map((m) => ({ ...m, cambios: cambios.filter((c) => c.mensajeId === m.id) }))
}

export interface FormState {
  error?: string
}

const texto = (fd: FormData, campo: string) => String(fd.get(campo) ?? '').trim() || null

/** Lee un monto escrito como 1.250.000, 1250000 o $ 1.250.000. Retorna null si no es un número. */
function leerMonto(valor: string): number | null {
  const limpio = valor.replace(/[$\s.]/g, '').replace(',', '.')
  if (!limpio) return 0
  const n = Number(limpio)
  return Number.isFinite(n) && n >= 0 ? n : null
}

function enLista<T extends string>(valor: string | null, lista: readonly T[]): T | null {
  return valor && (lista as readonly string[]).includes(valor) ? (valor as T) : null
}

/** Crea o actualiza una oportunidad desde la ficha. Con id actualiza; sin id crea. */
export async function guardarOportunidad(_prev: FormState, fd: FormData): Promise<FormState> {
  const usuario = await requireRol('vendedor')
  const db = getDb()
  const id = Number(fd.get('id')) || null

  const titulo = texto(fd, 'titulo')
  if (!titulo) return { error: 'El título es obligatorio.' }
  const etapaId = Number(fd.get('etapaId'))
  const [etapa] = await db.select().from(schema.crmEtapas).where(eq(schema.crmEtapas.id, etapaId)).limit(1)
  if (!etapa) return { error: 'Elige una etapa.' }
  const ingreso = leerMonto(String(fd.get('ingresoEsperado') ?? ''))
  if (ingreso === null) return { error: 'El ingreso esperado no es válido.' }
  const probabilidad = Number(fd.get('probabilidad') ?? 0)
  if (!Number.isInteger(probabilidad) || probabilidad < 0 || probabilidad > 100) {
    return { error: 'La probabilidad debe ser un número entre 0 y 100.' }
  }
  const fecha = texto(fd, 'fechaCierre')
  const contactoId = Number(fd.get('contactoId')) || null

  const valores = {
    titulo,
    etapaId,
    contactoId,
    tipo: (contactoId ? 'oportunidad' : 'lead') as 'lead' | 'oportunidad',
    // Lo escrito en el buscador de cliente sin elegir uno se guarda como nombre de contacto
    nombreContacto: texto(fd, 'nombreContacto') ?? (contactoId ? null : texto(fd, 'clienteTexto')),
    empresaNombre: texto(fd, 'empresaNombre'),
    email: texto(fd, 'email')?.toLowerCase() ?? null,
    telefono: texto(fd, 'telefono'),
    comuna: texto(fd, 'comuna'),
    vendedorId: Number(fd.get('vendedorId')) || null,
    ingresoEsperado: String(ingreso),
    probabilidad,
    prioridad: Math.max(0, Math.min(3, Number(fd.get('prioridad')) || 0)),
    fechaCierre: fecha ? new Date(`${fecha}T12:00:00`) : null,
    origen: enLista<Origen>(texto(fd, 'origen'), origenEnum.enumValues),
    tipoTrabajo: enLista<TipoTrabajo>(texto(fd, 'tipoTrabajo'), tipoTrabajoEnum.enumValues),
    descripcion: texto(fd, 'descripcion'),
    actualizadoEn: new Date(),
  }

  if (id) {
    const [actual] = await db.select().from(o).where(eq(o.id, id)).limit(1)
    if (!actual) return { error: 'La oportunidad ya no existe.' }
    const extra: Partial<CrmOportunidad> = {}
    if (actual.etapaId !== etapaId) {
      // Igual que al arrastrar: queda arriba de la nueva columna y ajusta el estado
      const [primera] = await db.select({ orden: o.orden }).from(o)
        .where(eq(o.etapaId, etapaId)).orderBy(asc(o.orden)).limit(1)
      extra.orden = (primera?.orden ?? 1) - 1
      if (etapa.esGanada) Object.assign(extra, { estado: 'ganada', probabilidad: 100, cerradaEn: new Date() })
      else if (actual.estado === 'ganada') Object.assign(extra, { estado: 'abierta', cerradaEn: null })
    }
    const nuevos = { ...valores, ...extra }
    await db.transaction(async (tx) => {
      await tx.update(o).set(nuevos).where(eq(o.id, id))
      await registrarMensaje(tx, {
        modelo: 'oportunidad', registroId: id, tipo: 'cambio', autorId: usuario.uid,
        cambios: await cambiosLegibles(actual, nuevos),
      })
    })
  } else {
    const [primera] = await db.select({ orden: o.orden }).from(o)
      .where(eq(o.etapaId, etapaId)).orderBy(asc(o.orden)).limit(1)
    await db.transaction(async (tx) => {
      const [fila] = await tx.insert(o).values({
        ...valores,
        orden: (primera?.orden ?? 1) - 1,
        estado: etapa.esGanada ? 'ganada' : 'abierta',
        cerradaEn: etapa.esGanada ? new Date() : null,
      }).returning({ id: o.id })
      await registrarMensaje(tx, {
        modelo: 'oportunidad', registroId: fila.id, tipo: 'sistema', autorId: usuario.uid, cuerpo: 'Oportunidad creada',
      })
    })
  }
  revalidatePath('/crm')
  redirect('/crm')
}

// ---------- Búsqueda de clientes ----------

/** Clientes para el selector de la tarjeta y la ficha (por nombre o RUT). */
export async function buscarClientes(q: string) {
  await requireRol('vendedor')
  const texto = q.trim()
  if (texto.length < 2) return []
  const patron = `%${texto}%`
  return getDb().select({ id: schema.contactos.id, nombre: schema.contactos.nombre, rut: schema.contactos.rut })
    .from(schema.contactos)
    .where(and(
      eq(schema.contactos.activo, true),
      eq(schema.contactos.esCliente, true),
      or(ilike(schema.contactos.nombre, patron), ilike(schema.contactos.rut, patron)),
    ))
    .orderBy(asc(schema.contactos.nombre))
    .limit(10)
}

// ---------- Historial legible ----------

const ESTADOS: Record<string, string> = { abierta: 'Abierta', ganada: 'Ganada', perdida: 'Perdida' }

/** Traduce los cambios a textos legibles: nombres de etapa, vendedor y montos en CLP. */
async function cambiosLegibles(antes: CrmOportunidad, despues: Partial<CrmOportunidad>) {
  const db = getDb()
  const nombreEtapa = async (v: unknown) => {
    if (!v) return null
    const [e] = await db.select({ n: schema.crmEtapas.nombre }).from(schema.crmEtapas).where(eq(schema.crmEtapas.id, Number(v)))
    return e?.n ?? null
  }
  const nombreUsuario = async (v: unknown) => {
    if (!v) return null
    const [u] = await db.select({ n: schema.usuarios.nombre }).from(schema.usuarios).where(eq(schema.usuarios.id, Number(v)))
    return u?.n ?? null
  }
  const nombreMotivo = async (v: unknown) => {
    if (!v) return null
    const [m] = await db.select({ n: schema.crmMotivosPerdida.nombre }).from(schema.crmMotivosPerdida)
      .where(eq(schema.crmMotivosPerdida.id, Number(v)))
    return m?.n ?? null
  }

  const cambios = compararCampos(antes, despues, [
    { campo: 'titulo', etiqueta: 'Título' },
    { campo: 'etapaId', etiqueta: 'Etapa' },
    { campo: 'estado', etiqueta: 'Estado', mostrar: (v) => ESTADOS[String(v)] ?? null },
    { campo: 'vendedorId', etiqueta: 'Vendedor' },
    { campo: 'ingresoEsperado', etiqueta: 'Ingreso esperado', mostrar: (v) => clp(v as string) },
    { campo: 'probabilidad', etiqueta: 'Probabilidad', mostrar: (v) => `${v} %` },
    { campo: 'motivoPerdidaId', etiqueta: 'Motivo de pérdida' },
    {
      campo: 'fechaCierre', etiqueta: 'Cierre estimado',
      mostrar: (v) => (v ? (v as Date).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' }) : null),
    },
  ])

  // Los ids se muestran por su nombre
  for (const c of cambios) {
    const traducir = c.campo === 'etapaId' ? nombreEtapa
      : c.campo === 'vendedorId' ? nombreUsuario
      : c.campo === 'motivoPerdidaId' ? nombreMotivo : null
    if (!traducir) continue
    c.valorAnterior = await traducir(antes[c.campo as keyof CrmOportunidad])
    c.valorNuevo = await traducir(despues[c.campo as keyof CrmOportunidad])
  }
  return cambios
}
