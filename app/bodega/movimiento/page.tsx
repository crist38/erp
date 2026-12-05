import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { listarBodegas, productosConStock, type TipoManual } from '@/app/actions/bodega'
import { Encabezado } from '@/app/components/ui'
import { MovimientoForm } from './MovimientoForm'

export const dynamic = 'force-dynamic'

const TIPOS: Record<TipoManual, { titulo: string; descripcion: string }> = {
  entrada: { titulo: 'Entrada a bodega', descripcion: 'Material recibido de un proveedor. Anote el documento (factura, guía o cotización de Veratec).' },
  salida: { titulo: 'Salida de bodega', descripcion: 'Material que sale de la empresa sin pasar por una orden de fabricación.' },
  traspaso: { titulo: 'Traspaso entre bodegas', descripcion: 'Por ejemplo, de la Bodega principal al Taller.' },
  merma: { titulo: 'Registrar merma', descripcion: 'Material quebrado o perdido. Pasa a la bodega Mermas y deja de contar como disponible.' },
}

export default async function MovimientoPage({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const { tipo: t } = await searchParams
  const tipo: TipoManual = t && t in TIPOS ? (t as TipoManual) : 'entrada'
  const [bodegas, productos] = await Promise.all([listarBodegas(), productosConStock()])
  return (
    <main className="max-w-4xl mx-auto p-4 sm:p-6">
      <Link href="/bodega" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-marca mb-2"><ArrowLeft size={14} /> Bodega</Link>
      <Encabezado titulo={TIPOS[tipo].titulo} descripcion={TIPOS[tipo].descripcion} />
      <MovimientoForm key={tipo} tipo={tipo} bodegas={bodegas.map((b) => ({ id: b.id, nombre: b.nombre, esMerma: b.esMerma }))} productos={productos} />
    </main>
  )
}
