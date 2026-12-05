// Crea las categorías y los insumos con control de stock para la bodega:
// planchas de vidrio, separadores (por espesor y color) y escuadras.
// Los perfiles de PVC y aluminio no se crean aquí: entran con su código de
// proveedor (ej. 66307VER153) al registrar la primera entrada o desde Productos.
// Se puede repetir: solo agrega lo que falta (busca por código) y no cambia lo que ya existe.
// Uso: npm run semilla-bodega
import { eq, inArray } from 'drizzle-orm'
import { closeDb, getDb, schema } from '../lib/db'
import { PRECIOS_VIDRIOS } from '../lib/cotizador/data/vidrios'
import { PRECIOS_SEPARADORES_DEFAULT } from '../lib/cotizador/configService'

const FORMATOS = [
  { sufijo: 'N', nombre: 'normal 1830x2440', m2: 1.83 * 2.44, tipos: null as string[] | null },
  // El formato jumbo se crea solo para incoloro; los demás se agregan desde Productos si se compran así
  { sufijo: 'J', nombre: 'jumbo 3300x2500', m2: 3.3 * 2.5, tipos: ['Incoloro'] },
]

const CATEGORIAS = ['Vidrio (planchas)', 'Separadores', 'Escuadras', 'Perfiles PVC', 'Perfiles aluminio']

type NuevoProducto = typeof schema.productos.$inferInsert

async function main() {
  const db = getDb()

  const cats = await db.select().from(schema.categoriasProducto).where(inArray(schema.categoriasProducto.nombre, CATEGORIAS))
  const faltan = CATEGORIAS.filter((n) => !cats.some((c) => c.nombre === n))
  if (faltan.length) cats.push(...await db.insert(schema.categoriasProducto).values(faltan.map((nombre) => ({ nombre }))).returning())
  const cat = (n: string) => cats.find((c) => c.nombre === n)!.id

  const base = { seVende: false, seCompra: true, controlaStock: true, esServicio: false }
  const productos: NuevoProducto[] = []

  for (const f of FORMATOS) {
    for (const v of PRECIOS_VIDRIOS) {
      if (f.tipos && !f.tipos.includes(v.tipo)) continue
      productos.push({
        ...base, codigo: `PL${f.sufijo}-${v.codigo}`, nombre: `Plancha ${v.tipo} ${v.espesor} mm ${f.nombre}`,
        categoriaId: cat('Vidrio (planchas)'), unidad: 'Plancha',
        costo: String(Math.round(v.precio * f.m2)),
      })
    }
  }

  for (const s of PRECIOS_SEPARADORES_DEFAULT) {
    productos.push({
      ...base, codigo: `SEP-${s.espesor}-${s.color.toUpperCase()}`, nombre: `Separador ${s.espesor} mm ${s.color}`,
      categoriaId: cat('Separadores'), unidad: 'Metro', costo: String(s.precioPorMl),
    })
  }

  // El cotizador usa "Escuadra porta sal {espesor - 0.5}"
  for (const e of [...new Set(PRECIOS_SEPARADORES_DEFAULT.map((s) => s.espesor))]) {
    productos.push({
      ...base, codigo: `ESC-${e}`, nombre: `Escuadra porta sal ${e - 0.5}`,
      categoriaId: cat('Escuadras'), unidad: 'Unidad',
    })
  }

  const existentes = await db.select({ codigo: schema.productos.codigo }).from(schema.productos)
    .where(inArray(schema.productos.codigo, productos.map((p) => p.codigo!)))
  const nuevos = productos.filter((p) => !existentes.some((x) => x.codigo === p.codigo))
  if (nuevos.length) await db.insert(schema.productos).values(nuevos)

  const principal = await db.select({ id: schema.bodegas.id }).from(schema.bodegas).where(eq(schema.bodegas.codigo, 'PRIN')).limit(1)

  console.log(`Categorías agregadas: ${faltan.length}`)
  console.log(`Productos agregados: ${nuevos.length} (de ${productos.length})`)
  if (!principal.length) console.log('Atención: no está la Bodega principal. Corra npm run db:migrate.')
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1 })
  .finally(() => closeDb())
