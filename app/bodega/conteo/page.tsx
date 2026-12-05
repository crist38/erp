import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { existenciasDeBodega, listarBodegas } from '@/app/actions/bodega'
import { Encabezado } from '@/app/components/ui'
import { ConteoForm } from './ConteoForm'

export const dynamic = 'force-dynamic'

export default async function ConteoPage({ searchParams }: { searchParams: Promise<{ bodega?: string }> }) {
  const { bodega } = await searchParams
  const bodegas = (await listarBodegas()).filter((b) => !b.esMerma)
  const bodegaId = bodegas.find((b) => b.id === Number(bodega))?.id ?? bodegas[0]?.id
  const filas = bodegaId ? await existenciasDeBodega(bodegaId) : []
  return (
    <main className="max-w-4xl mx-auto p-4 sm:p-6">
      <Link href="/bodega" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-marca mb-2"><ArrowLeft size={14} /> Bodega</Link>
      <Encabezado titulo="Conteo físico"
        descripcion="Anote lo que hay en la bodega. Al guardar, el saldo queda igual a lo contado y la diferencia queda como ajuste (o como stock inicial la primera vez). Deje en blanco lo que no contó." />
      <div className="flex flex-wrap gap-1 mb-4">
        {bodegas.map((b) => (
          <Link key={b.id} href={`/bodega/conteo?bodega=${b.id}`}
            className={`px-3 py-1.5 rounded-md text-sm ${b.id === bodegaId ? 'bg-marca text-white' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'}`}>
            {b.nombre}
          </Link>
        ))}
      </div>
      {bodegaId && (
        <ConteoForm key={bodegaId} bodegaId={bodegaId}
          filas={filas.map((f) => ({ id: f.id, codigo: f.codigo, nombre: f.nombre, unidad: f.unidad, categoria: f.categoria, actual: Number(f.cantidad) }))} />
      )}
    </main>
  )
}
