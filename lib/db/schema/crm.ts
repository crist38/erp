// CRM: pipeline de oportunidades, al estilo de crm.lead de Odoo.

import {
  pgTable, pgEnum, serial, integer, text, boolean, numeric, timestamp, doublePrecision,
  uniqueIndex, index, primaryKey,
} from 'drizzle-orm/pg-core'
import { contactos, usuarios } from './base'

// Columnas del tablero Kanban
export const crmEtapas = pgTable('crm_etapas', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(),
  secuencia: integer('secuencia').notNull().default(10),
  // % que se sugiere al entrar a la etapa
  probabilidad: integer('probabilidad').notNull().default(10),
  // Mover una oportunidad aquí la marca como ganada
  esGanada: boolean('es_ganada').notNull().default(false),
  // Columna colapsada en el Kanban
  plegada: boolean('plegada').notNull().default(false),
  activa: boolean('activa').notNull().default(true),
})

export const tipoOportunidadEnum = pgEnum('tipo_oportunidad', ['lead', 'oportunidad'])
export const estadoOportunidadEnum = pgEnum('estado_oportunidad', ['abierta', 'ganada', 'perdida'])
export const origenEnum = pgEnum('origen_oportunidad', [
  'web', 'telefono', 'whatsapp', 'referido', 'visita_local', 'cotizador', 'otro',
])
export const tipoTrabajoEnum = pgEnum('tipo_trabajo', [
  'termopanel', 'ventana_pvc', 'ventana_aluminio', 'reparacion', 'recambio', 'otro',
])

export const crmMotivosPerdida = pgTable('crm_motivos_perdida', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(),
  activo: boolean('activo').notNull().default(true),
}, (t) => [uniqueIndex('crm_motivos_perdida_nombre_idx').on(t.nombre)])

export const crmOportunidades = pgTable('crm_oportunidades', {
  id: serial('id').primaryKey(),
  titulo: text('titulo').notNull(),
  tipo: tipoOportunidadEnum('tipo').notNull().default('oportunidad'),
  estado: estadoOportunidadEnum('estado').notNull().default('abierta'),

  etapaId: integer('etapa_id').notNull().references(() => crmEtapas.id, { onDelete: 'restrict' }),
  // Posición dentro de la columna. Al soltar una tarjeta entre dos queda en el promedio.
  orden: doublePrecision('orden').notNull().default(0),

  // Cliente ya registrado...
  contactoId: integer('contacto_id').references(() => contactos.id, { onDelete: 'set null' }),
  // ...o datos sueltos del interesado mientras sea solo un lead
  nombreContacto: text('nombre_contacto'),
  empresaNombre: text('empresa_nombre'),
  email: text('email'),
  telefono: text('telefono'),
  comuna: text('comuna'),

  vendedorId: integer('vendedor_id').references(() => usuarios.id, { onDelete: 'set null' }),

  // Pesos chilenos
  ingresoEsperado: numeric('ingreso_esperado', { precision: 14, scale: 2 }).notNull().default('0'),
  probabilidad: integer('probabilidad').notNull().default(10),
  // 0 a 3 estrellas
  prioridad: integer('prioridad').notNull().default(0),
  fechaCierre: timestamp('fecha_cierre', { withTimezone: true }),
  cerradaEn: timestamp('cerrada_en', { withTimezone: true }),
  motivoPerdidaId: integer('motivo_perdida_id').references(() => crmMotivosPerdida.id, { onDelete: 'set null' }),

  origen: origenEnum('origen'),
  tipoTrabajo: tipoTrabajoEnum('tipo_trabajo'),
  descripcion: text('descripcion'),

  // false = archivada
  activo: boolean('activo').notNull().default(true),
  odooId: integer('odoo_id'),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('crm_oportunidades_odoo_id_idx').on(t.odooId),
  index('crm_oportunidades_etapa_orden_idx').on(t.etapaId, t.orden),
  index('crm_oportunidades_vendedor_estado_idx').on(t.vendedorId, t.estado),
  index('crm_oportunidades_contacto_idx').on(t.contactoId),
])

export const crmEtiquetas = pgTable('crm_etiquetas', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(),
  // Índice de una paleta fija de colores
  color: integer('color').notNull().default(0),
}, (t) => [uniqueIndex('crm_etiquetas_nombre_idx').on(t.nombre)])

export const crmOportunidadEtiquetas = pgTable('crm_oportunidad_etiquetas', {
  oportunidadId: integer('oportunidad_id').notNull().references(() => crmOportunidades.id, { onDelete: 'cascade' }),
  etiquetaId: integer('etiqueta_id').notNull().references(() => crmEtiquetas.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.oportunidadId, t.etiquetaId] })])

export type CrmEtapa = typeof crmEtapas.$inferSelect
export type CrmOportunidad = typeof crmOportunidades.$inferSelect
export type CrmEtiqueta = typeof crmEtiquetas.$inferSelect
export type CrmMotivoPerdida = typeof crmMotivosPerdida.$inferSelect
export type TipoTrabajo = (typeof tipoTrabajoEnum.enumValues)[number]
export type Origen = (typeof origenEnum.enumValues)[number]

// Cotizaciones hechas en otras apps (por ahora el cotizador Termopanel) enlazadas a una oportunidad.
// Las crea y actualiza el endpoint /api/integraciones/cotizador.
// termopanel: cotizador con Odoo o Firebase; erp: ventas propias (tabla ventas)
export const sistemaCotizacionEnum = pgEnum('sistema_cotizacion', ['termopanel', 'erp'])

export const crmCotizaciones = pgTable('crm_cotizaciones', {
  id: serial('id').primaryKey(),
  oportunidadId: integer('oportunidad_id').notNull().references(() => crmOportunidades.id, { onDelete: 'cascade' }),
  sistema: sistemaCotizacionEnum('sistema').notNull().default('termopanel'),
  // Tipo dentro del sistema: termopaneles, monoliticos, formas
  tipo: text('tipo').notNull(),
  // Id del documento en el sistema de origen (Firestore u Odoo)
  referencia: text('referencia').notNull(),
  // Número visible: TP-0012, S00045
  numero: text('numero'),
  // Neto en pesos chilenos
  total: numeric('total', { precision: 14, scale: 2 }).notNull().default('0'),
  confirmada: boolean('confirmada').notNull().default(false),
  url: text('url'),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('crm_cotizaciones_referencia_idx').on(t.sistema, t.tipo, t.referencia),
  index('crm_cotizaciones_oportunidad_idx').on(t.oportunidadId),
])

export type CrmCotizacion = typeof crmCotizaciones.$inferSelect
