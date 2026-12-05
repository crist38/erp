import Link from 'next/link'
import { getCurrentUser } from '@/app/actions/auth'
import { obtenerTablero, opcionesCrm } from '@/app/actions/crm'
import { Encabezado, inputClass } from '@/app/components/ui'
import { clp } from '@/lib/formato'
import { Tablero } from './_kanban/Tablero'

export const dynamic = 'force-dynamic'

export default async function CrmPage({ searchParams }: {
  searchParams: Promise<{ q?: string; mias?: string }>
}) {
  const { q = '', mias } = await searchParams
  const usuario = await getCurrentUser()
  const soloMias = mias === '1'
  const [{ etapas, tarjetas }, { motivos }] = await Promise.all([
    obtenerTablero({ q, vendedorId: soloMias ? usuario?.uid : undefined }),
    opcionesCrm(),
  ])
  const abiertas = tarjetas.filter((t) => t.estado === 'abierta')
  const total = abiertas.reduce((s, t) => s + t.ingreso, 0)

  const enlace = (m: boolean) => {
    const p = new URLSearchParams()
    if (q) p.set('q', q)
    if (m) p.set('mias', '1')
    return p.size ? `/crm?${p}` : '/crm'
  }

  return (
    <main className="p-4 sm:p-6">
      <Encabezado titulo="CRM · Pipeline"
        descripcion={`${abiertas.length} oportunidades abiertas por ${clp(total)}`}
        accion={{ href: '/crm/nueva', label: 'Nueva oportunidad' }} />

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <form className="flex-1 min-w-[14rem] max-w-md">
          {soloMias && <input type="hidden" name="mias" value="1" />}
          <input name="q" defaultValue={q} placeholder="Buscar por título o cliente..." className={inputClass} />
        </form>
        <Link href="/crm/actividades" className="px-3 py-1.5 rounded-md text-sm bg-white text-slate-600 hover:bg-slate-100 border border-slate-200 sm:ml-auto">
          Mis actividades
        </Link>
        <div className="flex gap-1">
          {[{ m: false, label: 'Todas' }, { m: true, label: 'Mis oportunidades' }].map(({ m, label }) => (
            <Link key={label} href={enlace(m)}
              className={`px-3 py-1.5 rounded-md text-sm ${soloMias === m ? 'bg-marca text-white' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'}`}>
              {label}
            </Link>
          ))}
        </div>
      </div>

      {etapas.length === 0 ? (
        <div className="bg-white rounded-lg p-8 text-center text-slate-500">
          No hay etapas creadas. Ejecuta <code className="bg-slate-100 px-1 rounded">npm run semilla-crm</code> para cargar las etapas iniciales.
        </div>
      ) : (
        <Tablero etapas={etapas} tarjetas={tarjetas} motivos={motivos} />
      )}
    </main>
  )
}
