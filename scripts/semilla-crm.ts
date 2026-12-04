// Carga las etapas, motivos de pérdida y tipos de actividad iniciales del CRM.
// Se puede repetir: solo agrega lo que falta y no cambia lo que ya existe.
// Uso: npm run semilla-crm
import { closeDb, getDb, schema } from '../lib/db'

const ETAPAS = [
  { nombre: 'Nuevo', secuencia: 10, probabilidad: 10 },
  { nombre: 'Calificado', secuencia: 20, probabilidad: 20 },
  { nombre: 'Visita de medición', secuencia: 30, probabilidad: 40 },
  { nombre: 'Cotización enviada', secuencia: 40, probabilidad: 60 },
  { nombre: 'Negociación', secuencia: 50, probabilidad: 80 },
  { nombre: 'Ganado', secuencia: 60, probabilidad: 100, esGanada: true },
]

const MOTIVOS = ['Precio', 'Plazo de entrega', 'Eligió a otro proveedor', 'Sin respuesta', 'Postergó el proyecto']

const TIPOS_ACTIVIDAD = [
  { nombre: 'Llamada', icono: 'phone', diasPorDefecto: 1, secuencia: 10 },
  { nombre: 'Reunión', icono: 'users', diasPorDefecto: 2, secuencia: 20 },
  { nombre: 'Correo', icono: 'mail', diasPorDefecto: 1, secuencia: 30 },
  { nombre: 'Visita de medición', icono: 'ruler', diasPorDefecto: 3, secuencia: 40 },
  { nombre: 'Por hacer', icono: 'check-square', diasPorDefecto: 0, secuencia: 50 },
]

async function main() {
  const db = getDb()

  const etapas = await db.select({ nombre: schema.crmEtapas.nombre }).from(schema.crmEtapas)
  const nuevasEtapas = ETAPAS.filter((e) => !etapas.some((x) => x.nombre === e.nombre))
  if (nuevasEtapas.length) await db.insert(schema.crmEtapas).values(nuevasEtapas)

  const nuevosMotivos = await db.insert(schema.crmMotivosPerdida)
    .values(MOTIVOS.map((nombre) => ({ nombre })))
    .onConflictDoNothing().returning({ id: schema.crmMotivosPerdida.id })

  const tipos = await db.select({ nombre: schema.tiposActividad.nombre }).from(schema.tiposActividad)
  const nuevosTipos = TIPOS_ACTIVIDAD.filter((t) => !tipos.some((x) => x.nombre === t.nombre))
  if (nuevosTipos.length) await db.insert(schema.tiposActividad).values(nuevosTipos)

  console.log(`Etapas agregadas: ${nuevasEtapas.length}`)
  console.log(`Motivos de pérdida agregados: ${nuevosMotivos.length}`)
  console.log(`Tipos de actividad agregados: ${nuevosTipos.length}`)
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1 })
  .finally(() => closeDb())
