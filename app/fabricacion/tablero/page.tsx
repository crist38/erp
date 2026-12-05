import Link from 'next/link'
import { tableroTalleres } from '@/app/actions/fabricacion'
import { getCurrentUser } from '@/app/actions/auth'
import { Encabezado } from '@/app/components/ui'
import { ESTADO_OT_CLASES, ESTADO_OT_LABELS, partesDescripcion } from '@/lib/fabricacion/estados'
import Pestanas from '../_Pestanas'

export const dynamic = 'force-dynamic'

export default async function TableroPage() {
  const [talleres, user] = await Promise.all([tableroTalleres(), getCurrentUser()])
  return (
    <main className="max-w-screen-2xl mx-auto p-4 sm:p-6">
      <Encabezado titulo="Fabricación" descripcion="Trabajo pendiente de cada taller. Los operarios lo trabajan desde Talleres." />
      <Pestanas activa="tablero" admin={user?.rol === 'administracion'} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {talleres.map((t) => {
          const activas = t.ots.filter((o) => o.estado !== 'espera')
          const espera = t.ots.length - activas.length
          return (
            <section key={t.id} className="bg-white rounded-lg shadow-sm">
              <header className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
                <h2 className="font-medium text-slate-700">{t.nombre}</h2>
                <span className="text-xs text-slate-500">{activas.length} por hacer{espera ? ` · ${espera} en espera` : ''}</span>
              </header>
              <ul className="divide-y divide-slate-100 max-h-[28rem] overflow-y-auto">
                {activas.map((o) => {
                  const d = partesDescripcion(o.nombre)
                  return (
                    <li key={o.id} className="px-4 py-2 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <Link href={`/fabricacion/${o.ofId}`} className="text-marca hover:underline">{o.ofNumero}{o.ventaNumero ? ` · ${o.ventaNumero}` : ''}</Link>
                        <span className={`px-2 py-0.5 rounded text-xs ${ESTADO_OT_CLASES[o.estado]}`}>{ESTADO_OT_LABELS[o.estado]}</span>
                      </div>
                      <div className="text-slate-700">{d.titulo}</div>
                      {d.detalle && <div className="text-xs text-slate-500">{d.detalle}</div>}
                    </li>
                  )
                })}
                {!activas.length && <li className="px-4 py-6 text-center text-sm text-slate-400">Sin trabajo listo.</li>}
              </ul>
            </section>
          )
        })}
      </div>
    </main>
  )
}
