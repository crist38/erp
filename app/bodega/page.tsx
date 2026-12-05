import Link from 'next/link'
import { AlertTriangle, ArrowLeftRight, ClipboardCheck, History, PackageMinus, PackagePlus, Trash2 } from 'lucide-react'
import { listarBodegas, listarExistencias } from '@/app/actions/bodega'
import { getCurrentUser } from '@/app/actions/auth'
import { Encabezado, inputClass } from '@/app/components/ui'
import { cantidad } from '@/lib/bodega/formato'

export const dynamic = 'force-dynamic'

export default async function BodegaPage({ searchParams }: { searchParams: Promise<{ q?: string; bajo?: string }> }) {
  const { q = '', bajo } = await searchParams
  const soloBajo = bajo === '1'
  const [bodegas, filas, todas, usuario] = await Promise.all([
    listarBodegas(), listarExistencias(q, soloBajo), soloBajo ? null : listarExistencias('', true), getCurrentUser(),
  ])
  const nBajo = soloBajo ? filas.length : todas!.length
  const edita = usuario && ['bodega', 'administracion'].includes(usuario.rol)

  const acciones = [
    { href: '/bodega/movimiento?tipo=entrada', label: 'Entrada', icon: PackagePlus },
    { href: '/bodega/movimiento?tipo=salida', label: 'Salida', icon: PackageMinus },
    { href: '/bodega/movimiento?tipo=traspaso', label: 'Traspaso', icon: ArrowLeftRight },
    { href: '/bodega/movimiento?tipo=merma', label: 'Merma', icon: Trash2 },
    { href: '/bodega/conteo', label: 'Conteo físico', icon: ClipboardCheck },
  ]

  return (
    <main className="max-w-screen-2xl mx-auto p-4 sm:p-6">
      <Encabezado titulo="Bodega" descripcion="Existencias por bodega. El disponible no cuenta lo que está en Mermas." />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {edita && acciones.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm border border-slate-200 bg-white text-slate-700 hover:border-marca hover:text-marca">
            <Icon size={15} /> {label}
          </Link>
        ))}
        <Link href="/bodega/movimientos"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm border border-slate-200 bg-white text-slate-700 hover:border-marca hover:text-marca">
          <History size={15} /> Movimientos
        </Link>
      </div>

      {nBajo > 0 && (
        <Link href={soloBajo ? '/bodega' : '/bodega?bajo=1'}
          className="mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800 hover:bg-amber-100">
          <AlertTriangle size={16} />
          {nBajo === 1 ? '1 insumo está' : `${nBajo} insumos están`} en o bajo su stock mínimo.
          <span className="underline ml-auto">{soloBajo ? 'Ver todos' : 'Ver solo esos'}</span>
        </Link>
      )}

      <form className="mb-4 flex gap-2">
        {soloBajo && <input type="hidden" name="bajo" value="1" />}
        <input name="q" defaultValue={q} placeholder="Buscar por nombre o código..." className={`${inputClass} max-w-md`} />
      </form>

      <div className="bg-white rounded-lg shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600 text-left">
            <tr>
              <th className="px-3 py-2 font-medium">Código</th>
              <th className="px-3 py-2 font-medium">Producto</th>
              <th className="px-3 py-2 font-medium">Unidad</th>
              {bodegas.map((b) => (
                <th key={b.id} className={`px-3 py-2 font-medium text-right ${b.esMerma ? 'text-slate-400' : ''}`}>{b.nombre}</th>
              ))}
              <th className="px-3 py-2 font-medium text-right">Disponible</th>
              <th className="px-3 py-2 font-medium text-right">Mínimo</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f, i) => {
              const nuevaCategoria = i === 0 || filas[i - 1].categoria !== f.categoria
              return [
                nuevaCategoria && (
                  <tr key={`c-${f.id}`} className="bg-slate-50/60">
                    <td colSpan={bodegas.length + 5} className="px-3 pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {f.categoria ?? 'Sin categoría'}
                    </td>
                  </tr>
                ),
                <tr key={f.id} className={`border-t border-slate-100 hover:bg-slate-50 ${f.bajoMinimo ? 'bg-amber-50/60' : ''}`}>
                  <td className="px-3 py-1.5 text-slate-500">{f.codigo ?? '—'}</td>
                  <td className="px-3 py-1.5">
                    <Link href={`/bodega/movimientos?producto=${f.id}`} className="text-marca hover:underline">{f.nombre}</Link>
                  </td>
                  <td className="px-3 py-1.5 text-slate-500">{f.unidad}</td>
                  {bodegas.map((b) => (
                    <td key={b.id} className={`px-3 py-1.5 text-right tabular-nums ${b.esMerma ? 'text-slate-400' : ''}`}>
                      {f.porBodega[b.id] ? cantidad(f.porBodega[b.id]) : <span className="text-slate-300">0</span>}
                    </td>
                  ))}
                  <td className={`px-3 py-1.5 text-right tabular-nums font-semibold ${f.bajoMinimo ? 'text-amber-700' : ''}`}>
                    {cantidad(f.disponible)}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-slate-500">{f.stockMinimo ? cantidad(f.stockMinimo) : '—'}</td>
                </tr>,
              ]
            })}
            {filas.length === 0 && (
              <tr><td colSpan={bodegas.length + 5} className="px-4 py-8 text-center text-slate-500">
                {q || soloBajo ? 'No hay productos que coincidan.' : 'Aún no hay productos con control de stock. Márquelos en Productos ("Controla stock en bodega") o cargue los insumos con npm run semilla-bodega.'}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  )
}
