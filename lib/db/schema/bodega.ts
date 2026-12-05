// Bodega: existencias por producto y bodega, y cada movimiento que las cambia.
// El saldo (existencias) nunca se edita a mano: lo actualiza registrarMovimiento
// (lib/bodega/stock.ts) en la misma transacción que guarda el movimiento, así
// todo saldo se puede explicar sumando sus movimientos. Un ajuste es otro movimiento.

import {
  pgTable, pgEnum, serial, integer, text, boolean, numeric, timestamp, index, primaryKey, uniqueIndex,
} from 'drizzle-orm/pg-core'
import { productos, usuarios } from './base'

export const bodegas = pgTable('bodegas', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(),
  // Código corto: PRIN, TALL, DESP, MERM
  codigo: text('codigo').notNull(),
  // Mermas guarda lo perdido: no cuenta como disponible
  esMerma: boolean('es_merma').notNull().default(false),
  secuencia: integer('secuencia').notNull().default(10),
  activa: boolean('activa').notNull().default(true),
}, (t) => [uniqueIndex('bodegas_codigo_idx').on(t.codigo)])

export const tipoMovimientoEnum = pgEnum('tipo_movimiento', [
  'stock_inicial', // primer conteo de un producto en una bodega
  'entrada',       // compra o recepción de proveedor
  'salida',        // salida manual (venta de insumo, préstamo, etc.)
  'traspaso',      // de una bodega a otra
  'ajuste',        // diferencia de un conteo físico
  'consumo',       // usado por una orden de fabricación (etapa 4)
  'produccion',    // producto terminado que sale de fabricación (etapa 4)
  'entrega',       // entregado al cliente (etapa 4)
  'merma',         // pérdida o quiebre
])

export const movimientosStock = pgTable('movimientos_stock', {
  id: serial('id').primaryKey(),
  fecha: timestamp('fecha', { withTimezone: true }).notNull().defaultNow(),
  tipo: tipoMovimientoEnum('tipo').notNull(),
  productoId: integer('producto_id').notNull().references(() => productos.id, { onDelete: 'restrict' }),
  // Siempre positiva; el sentido lo dan las bodegas
  cantidad: numeric('cantidad', { precision: 14, scale: 3 }).notNull(),
  // null = viene de fuera (proveedor, ajuste a favor)
  desdeBodegaId: integer('desde_bodega_id').references(() => bodegas.id, { onDelete: 'restrict' }),
  // null = sale fuera (cliente, ajuste en contra)
  haciaBodegaId: integer('hacia_bodega_id').references(() => bodegas.id, { onDelete: 'restrict' }),
  // Documento de origen: "Veratec OPP-730079", "Conteo 2026-12-05", "OF/00012"
  documento: text('documento'),
  notas: text('notas'),
  // Costo unitario en una entrada, para valorizar el stock más adelante
  costoUnitario: numeric('costo_unitario', { precision: 14, scale: 2 }),
  usuarioId: integer('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('movimientos_stock_producto_idx').on(t.productoId, t.fecha),
  index('movimientos_stock_fecha_idx').on(t.fecha),
])

export const existencias = pgTable('existencias', {
  productoId: integer('producto_id').notNull().references(() => productos.id, { onDelete: 'cascade' }),
  bodegaId: integer('bodega_id').notNull().references(() => bodegas.id, { onDelete: 'cascade' }),
  cantidad: numeric('cantidad', { precision: 14, scale: 3 }).notNull().default('0'),
  // Apartado para órdenes de fabricación (etapa 3); disponible = cantidad - reservada
  reservada: numeric('reservada', { precision: 14, scale: 3 }).notNull().default('0'),
  actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.productoId, t.bodegaId] }),
  index('existencias_bodega_idx').on(t.bodegaId),
])

export type Bodega = typeof bodegas.$inferSelect
export type MovimientoStock = typeof movimientosStock.$inferSelect
export type TipoMovimiento = (typeof tipoMovimientoEnum.enumValues)[number]
