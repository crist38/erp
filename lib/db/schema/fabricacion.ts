// Fabricación propia (Paso 3, etapa 3): reemplaza mrp.production / mrp.workorder de Odoo
// cuando MODO_FABRICACION=propio.
//
// Una orden de fabricación (OF) es un producto a fabricar (un termopanel, un monolítico o una
// ventana) y tiene una orden de trabajo (OT) por taller, en secuencia: cuando un taller termina
// su OT, la siguiente queda lista. Los componentes son lo que la OF necesita de bodega; se
// descuentan del stock en la etapa 4. Talleres (/talleres) lee y cierra estas OTs.

import {
  pgTable, pgEnum, pgSequence, serial, integer, text, boolean, numeric, timestamp, jsonb,
  uniqueIndex, index, primaryKey,
} from 'drizzle-orm/pg-core'
import { productos, usuarios } from './base'
import { ventas, ventaLineas } from './ventas'

export const lineaTallerEnum = pgEnum('linea_taller', ['vidrio', 'pvc', 'aluminio'])

export const talleres = pgTable('talleres', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(),
  // CVID, TERMO, PVC1, PVC2, PVC3, ALU
  codigo: text('codigo').notNull(),
  linea: lineaTallerEnum('linea').notNull(),
  secuencia: integer('secuencia').notNull().default(10),
  activo: boolean('activo').notNull().default(true),
}, (t) => [uniqueIndex('talleres_codigo_idx').on(t.codigo)])

// Talleres que ve cada operario en /talleres. Sin filas, ve todos.
export const operariosTalleres = pgTable('operarios_talleres', {
  usuarioId: integer('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  tallerId: integer('taller_id').notNull().references(() => talleres.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.usuarioId, t.tallerId] })])

export const tipoOfEnum = pgEnum('tipo_of', ['termopanel', 'monolitico', 'ventana_pvc', 'ventana_aluminio'])
export const estadoOfEnum = pgEnum('estado_of', ['confirmada', 'en_curso', 'terminada', 'cancelada'])
export const estadoOtEnum = pgEnum('estado_ot', ['espera', 'lista', 'en_curso', 'pausada', 'terminada', 'cancelada'])

// OF/00001, OF/00002...
export const ofNumeroSeq = pgSequence('ordenes_fabricacion_numero_seq', { startWith: 1 })

export const ordenesFabricacion = pgTable('ordenes_fabricacion', {
  id: serial('id').primaryKey(),
  numero: text('numero').notNull(),
  tipo: tipoOfEnum('tipo').notNull(),
  estado: estadoOfEnum('estado').notNull().default('confirmada'),
  ventaId: integer('venta_id').references(() => ventas.id, { onDelete: 'set null' }),
  ventaLineaId: integer('venta_linea_id').references(() => ventaLineas.id, { onDelete: 'set null' }),
  // Posición en la venta o en WinPerfil: V1, V3...
  posicion: text('posicion'),
  cliente: text('cliente'),
  // Texto con | como las órdenes de Odoo: "[V1] Termopanel 540 x 1380 mm | C1: ... | C2: ..."
  descripcion: text('descripcion').notNull(),
  cantidad: numeric('cantidad', { precision: 14, scale: 3 }).notNull().default('1'),
  horasPrevistas: numeric('horas_previstas', { precision: 8, scale: 2 }),
  // Ítem del cotizador o ventana del Listado de montaje
  detalle: jsonb('detalle'),
  creadoPor: integer('creado_por').references(() => usuarios.id, { onDelete: 'set null' }),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  terminadaEn: timestamp('terminada_en', { withTimezone: true }),
}, (t) => [
  uniqueIndex('ordenes_fabricacion_numero_idx').on(t.numero),
  index('ordenes_fabricacion_venta_idx').on(t.ventaId),
  index('ordenes_fabricacion_estado_idx').on(t.estado),
])

export const ofComponentes = pgTable('of_componentes', {
  id: serial('id').primaryKey(),
  ofId: integer('of_id').notNull().references(() => ordenesFabricacion.id, { onDelete: 'cascade' }),
  // Producto de bodega, si se reconoce (planchas, separadores, escuadras, perfiles por código)
  productoId: integer('producto_id').references(() => productos.id, { onDelete: 'set null' }),
  codigo: text('codigo'),
  descripcion: text('descripcion').notNull(),
  cantidad: numeric('cantidad', { precision: 14, scale: 3 }).notNull(),
  unidad: text('unidad').notNull().default('Unidad'),
  // Medida de corte u otra nota: "2 × 1586 mm, 135°/45°"
  nota: text('nota'),
  secuencia: integer('secuencia').notNull().default(10),
}, (t) => [index('of_componentes_of_idx').on(t.ofId)])

export const ordenesTrabajo = pgTable('ordenes_trabajo', {
  id: serial('id').primaryKey(),
  ofId: integer('of_id').notNull().references(() => ordenesFabricacion.id, { onDelete: 'cascade' }),
  tallerId: integer('taller_id').notNull().references(() => talleres.id, { onDelete: 'restrict' }),
  secuencia: integer('secuencia').notNull().default(10),
  nombre: text('nombre').notNull(),
  estado: estadoOtEnum('estado').notNull().default('espera'),
  cantidad: numeric('cantidad', { precision: 14, scale: 3 }).notNull().default('1'),
  cantidadHecha: numeric('cantidad_hecha', { precision: 14, scale: 3 }).notNull().default('0'),
  // Minutos
  duracionPrevista: numeric('duracion_prevista', { precision: 10, scale: 2 }).notNull().default('60'),
  iniciadaEn: timestamp('iniciada_en', { withTimezone: true }),
  terminadaEn: timestamp('terminada_en', { withTimezone: true }),
  terminadaPor: integer('terminada_por').references(() => usuarios.id, { onDelete: 'set null' }),
}, (t) => [
  index('ordenes_trabajo_of_idx').on(t.ofId),
  index('ordenes_trabajo_taller_idx').on(t.tallerId, t.estado),
])

// Cada tramo de trabajo de un operario en una OT (iniciar → pausar o terminar)
export const otTiempos = pgTable('ot_tiempos', {
  id: serial('id').primaryKey(),
  otId: integer('ot_id').notNull().references(() => ordenesTrabajo.id, { onDelete: 'cascade' }),
  usuarioId: integer('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
  inicio: timestamp('inicio', { withTimezone: true }).notNull().defaultNow(),
  fin: timestamp('fin', { withTimezone: true }),
}, (t) => [index('ot_tiempos_ot_idx').on(t.otId)])

// Merma informada al cerrar una OT. Pasa a la bodega Mermas en la etapa 4.
export const ofMermas = pgTable('of_mermas', {
  id: serial('id').primaryKey(),
  ofId: integer('of_id').notNull().references(() => ordenesFabricacion.id, { onDelete: 'cascade' }),
  otId: integer('ot_id').references(() => ordenesTrabajo.id, { onDelete: 'set null' }),
  componenteId: integer('componente_id').references(() => ofComponentes.id, { onDelete: 'set null' }),
  productoId: integer('producto_id').references(() => productos.id, { onDelete: 'set null' }),
  descripcion: text('descripcion').notNull(),
  cantidad: numeric('cantidad', { precision: 14, scale: 3 }).notNull(),
  unidad: text('unidad').notNull().default('Unidad'),
  usuarioId: integer('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('of_mermas_of_idx').on(t.ofId)])

export type Taller = typeof talleres.$inferSelect
export type OrdenFabricacion = typeof ordenesFabricacion.$inferSelect
export type OrdenTrabajo = typeof ordenesTrabajo.$inferSelect
export type OfComponente = typeof ofComponentes.$inferSelect
export type TipoOf = (typeof tipoOfEnum.enumValues)[number]
export type EstadoOf = (typeof estadoOfEnum.enumValues)[number]
export type EstadoOt = (typeof estadoOtEnum.enumValues)[number]
