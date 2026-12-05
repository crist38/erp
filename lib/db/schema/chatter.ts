// Actividades programadas e historial (Chatter), compartidos por todos los módulos.
// No apuntan a una tabla fija: guardan el tipo de registro (modelo) y su id,
// así ventas, fabricación y tickets usarán las mismas tablas.
// Al borrar un registro, el código debe borrar sus actividades y mensajes.

import { pgTable, pgEnum, serial, integer, text, boolean, timestamp, index } from 'drizzle-orm/pg-core'
import { usuarios } from './base'

// Crece con cada módulo: venta, orden_fabricacion, ticket...
export const modeloEnum = pgEnum('modelo', ['oportunidad', 'contacto', 'venta', 'orden_fabricacion'])

export const tiposActividad = pgTable('tipos_actividad', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(),
  // Nombre del ícono de Lucide: phone, users, mail, ruler, check-square
  icono: text('icono').notNull().default('check-square'),
  // Vence en N días al programarla
  diasPorDefecto: integer('dias_por_defecto').notNull().default(0),
  secuencia: integer('secuencia').notNull().default(10),
  activo: boolean('activo').notNull().default(true),
})

// Actividad PENDIENTE. Al marcarla hecha se borra y queda un mensaje en el chatter.
export const actividades = pgTable('actividades', {
  id: serial('id').primaryKey(),
  modelo: modeloEnum('modelo').notNull(),
  registroId: integer('registro_id').notNull(),
  tipoId: integer('tipo_id').notNull().references(() => tiposActividad.id, { onDelete: 'restrict' }),
  resumen: text('resumen'),
  nota: text('nota'),
  // Fecha, y hora si es una reunión
  vence: timestamp('vence', { withTimezone: true }).notNull(),
  asignadaAId: integer('asignada_a_id').notNull().references(() => usuarios.id),
  creadaPorId: integer('creada_por_id').notNull().references(() => usuarios.id),
  creadaEn: timestamp('creada_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('actividades_registro_idx').on(t.modelo, t.registroId),
  index('actividades_asignada_vence_idx').on(t.asignadaAId, t.vence),
])

export const tipoMensajeEnum = pgEnum('tipo_mensaje', [
  'nota', // nota interna escrita por un usuario
  'cambio', // seguimiento automático de campos
  'actividad', // actividad marcada como hecha
  'sistema', // "Oportunidad creada", "Marcada como perdida"
])

export const mensajes = pgTable('mensajes', {
  id: serial('id').primaryKey(),
  modelo: modeloEnum('modelo').notNull(),
  registroId: integer('registro_id').notNull(),
  tipo: tipoMensajeEnum('tipo').notNull(),
  cuerpo: text('cuerpo'),
  // null = lo escribió el sistema
  autorId: integer('autor_id').references(() => usuarios.id, { onDelete: 'set null' }),
  tipoActividadId: integer('tipo_actividad_id').references(() => tiposActividad.id, { onDelete: 'set null' }),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('mensajes_registro_idx').on(t.modelo, t.registroId, t.creadoEn)])

// Detalle de un mensaje tipo "cambio": Etapa: Calificado → Cotización enviada
export const mensajeCambios = pgTable('mensaje_cambios', {
  id: serial('id').primaryKey(),
  mensajeId: integer('mensaje_id').notNull().references(() => mensajes.id, { onDelete: 'cascade' }),
  campo: text('campo').notNull(),
  etiqueta: text('etiqueta').notNull(),
  valorAnterior: text('valor_anterior'),
  valorNuevo: text('valor_nuevo'),
}, (t) => [index('mensaje_cambios_mensaje_idx').on(t.mensajeId)])

// Fotos de la obra, planos, cotizaciones en PDF
export const adjuntos = pgTable('adjuntos', {
  id: serial('id').primaryKey(),
  mensajeId: integer('mensaje_id').notNull().references(() => mensajes.id, { onDelete: 'cascade' }),
  nombre: text('nombre').notNull(),
  ruta: text('ruta').notNull(),
  mime: text('mime').notNull(),
  bytes: integer('bytes').notNull(),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('adjuntos_mensaje_idx').on(t.mensajeId)])

export type Modelo = (typeof modeloEnum.enumValues)[number]
export type Mensaje = typeof mensajes.$inferSelect
export type Actividad = typeof actividades.$inferSelect
