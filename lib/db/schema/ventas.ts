// Ventas propias (Paso 3, etapa 2): cotización y venta en un solo registro, como sale.order de Odoo.
// Las usa el Cotizador cuando MODO_VENTAS=propio, y las ventanas de PVC y aluminio
// se cargan desde el presupuesto PDF de WinPerfil.

import {
  pgTable, pgEnum, pgSequence, serial, integer, text, numeric, timestamp, date, jsonb, customType,
  uniqueIndex, index,
} from 'drizzle-orm/pg-core'
import { contactos, usuarios, productos } from './base'
import { crmOportunidades } from './crm'

export const tipoVentaEnum = pgEnum('tipo_venta', [
  'termopaneles', 'monoliticos', 'formas', 'ventanas_pvc', 'ventanas_aluminio',
])
export const estadoVentaEnum = pgEnum('estado_venta', [
  'borrador', 'enviada', 'confirmada', 'en_fabricacion', 'lista_entrega', 'entregada', 'cancelada',
])

// Número visible S10001, S10002... Parte en 10001 para no confundirse con las ventas de Odoo (S00001...)
export const ventasNumeroSeq = pgSequence('ventas_numero_seq', { startWith: 10001 })

export const ventas = pgTable('ventas', {
  id: serial('id').primaryKey(),
  numero: text('numero').notNull(),
  tipo: tipoVentaEnum('tipo').notNull(),
  estado: estadoVentaEnum('estado').notNull().default('borrador'),
  clienteId: integer('cliente_id').notNull().references(() => contactos.id, { onDelete: 'restrict' }),
  vendedorId: integer('vendedor_id').references(() => usuarios.id, { onDelete: 'set null' }),
  oportunidadId: integer('oportunidad_id').references(() => crmOportunidades.id, { onDelete: 'set null' }),
  obra: text('obra'),
  fechaEntrega: text('fecha_entrega'),
  // Presupuesto de origen (ej. WinPerfil A/46 - 1)
  referenciaExterna: text('referencia_externa'),
  neto: numeric('neto', { precision: 14, scale: 2 }).notNull().default('0'),
  iva: numeric('iva', { precision: 14, scale: 2 }).notNull().default('0'),
  total: numeric('total', { precision: 14, scale: 2 }).notNull().default('0'),
  // Factura emitida en el portal del SII
  folioFactura: text('folio_factura'),
  fechaFactura: date('fecha_factura'),
  // Medidas de termopaneles para Fabricación de obras (mismo formato que el adjunto de Odoo)
  medidasFabricacion: jsonb('medidas_fabricacion'),
  confirmadaEn: timestamp('confirmada_en', { withTimezone: true }),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('ventas_numero_idx').on(t.numero),
  index('ventas_cliente_idx').on(t.clienteId),
  index('ventas_oportunidad_idx').on(t.oportunidadId),
  index('ventas_estado_idx').on(t.estado, t.creadoEn),
])

// Una fila por posición (V1, V2...). cantidad y precioUnitario siguen la convención del
// cotizador con Odoo (m² y precio por m²); subtotal es lo que vale la línea.
export const ventaLineas = pgTable('venta_lineas', {
  id: serial('id').primaryKey(),
  ventaId: integer('venta_id').notNull().references(() => ventas.id, { onDelete: 'cascade' }),
  secuencia: integer('secuencia').notNull().default(0),
  productoId: integer('producto_id').references(() => productos.id, { onDelete: 'set null' }),
  descripcion: text('descripcion').notNull(),
  cantidad: numeric('cantidad', { precision: 14, scale: 3 }).notNull().default('1'),
  precioUnitario: numeric('precio_unitario', { precision: 14, scale: 2 }).notNull().default('0'),
  descuento: numeric('descuento', { precision: 5, scale: 2 }).notNull().default('0'),
  subtotal: numeric('subtotal', { precision: 14, scale: 2 }).notNull().default('0'),
  anchoM: numeric('ancho_m', { precision: 10, scale: 4 }),
  altoM: numeric('alto_m', { precision: 10, scale: 4 }),
  // Datos del ítem tal como los arma el cotizador (medidas, cristales, separador, extras, figura)
  detalle: jsonb('detalle'),
}, (t) => [index('venta_lineas_venta_idx').on(t.ventaId, t.secuencia)])

export const ventaAbonos = pgTable('venta_abonos', {
  id: serial('id').primaryKey(),
  ventaId: integer('venta_id').notNull().references(() => ventas.id, { onDelete: 'cascade' }),
  fecha: date('fecha').notNull(),
  monto: numeric('monto', { precision: 14, scale: 2 }).notNull(),
  medio: text('medio').notNull(),
  nota: text('nota'),
}, (t) => [index('venta_abonos_venta_idx').on(t.ventaId)])

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' })

// PDFs de WinPerfil y otros documentos de la venta
export const ventaAdjuntos = pgTable('venta_adjuntos', {
  id: serial('id').primaryKey(),
  ventaId: integer('venta_id').notNull().references(() => ventas.id, { onDelete: 'cascade' }),
  nombre: text('nombre').notNull(),
  tipoMime: text('tipo_mime').notNull(),
  tamano: integer('tamano').notNull(),
  contenido: bytea('contenido').notNull(),
  subidoPor: integer('subido_por').references(() => usuarios.id, { onDelete: 'set null' }),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('venta_adjuntos_venta_idx').on(t.ventaId)])

// Configuración guardada como JSON por clave (precios del cotizador, antes en Firebase)
export const configuracion = pgTable('configuracion', {
  clave: text('clave').primaryKey(),
  valor: jsonb('valor').notNull(),
  actualizadoPor: integer('actualizado_por').references(() => usuarios.id, { onDelete: 'set null' }),
  actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
})

export type Venta = typeof ventas.$inferSelect
export type VentaLinea = typeof ventaLineas.$inferSelect
export type TipoVenta = (typeof tipoVentaEnum.enumValues)[number]
export type EstadoVenta = (typeof estadoVentaEnum.enumValues)[number]
