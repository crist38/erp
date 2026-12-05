// Esquema de la base de datos propia (PostgreSQL), que reemplaza de a poco a Odoo.
// Los campos odoo_id guardan el id del registro original para poder importar
// varias veces sin duplicar y para cruzar datos mientras Odoo siga en uso.
// Los campos sodival_id cumplen el mismo papel para la base Access antigua (SODIVALBD.mdb).
//
// Cada módulo tiene su archivo en schema/ y aquí se reexportan todos.

export * from './schema/base'
export * from './schema/crm'
export * from './schema/chatter'
export * from './schema/bodega'
export * from './schema/ventas'
export * from './schema/fabricacion'
