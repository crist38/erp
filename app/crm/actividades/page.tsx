import Link from 'next/link'
import { misActividades, type FiltroMisActividades } from '@/app/actions/chatter'
import { Encabezado } from '@/app/components/ui'
import { IconoActividad } from '@/app/components/chatter/IconoActividad'
import { CLASES_VENCIMIENTO, estadoVencimiento, textoVencimiento } from '@/lib/chatter/fechas'

export const dynamic = 'force-dynamic'

const FILTROS: { valor: FiltroMisActividades; label: string }[] = [
  { valor: 'todas', label: 'Todas' },
  { valor: 'vencidas', label: 'Vencidas' },
  { valor: 'hoy', label: 'Hoy' },
  { valor: 'proximas', label: 'Próximas' },
]

export default async function MisActividadesPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const { f } = await searchParams
  const filtro = FILTROS.some((x) => x.valor === f) ? (f as FiltroMisActividades) : 'todas'
  const actividades = await misActividades(filtro)

  return (
    <main className="max-w-4xl mx-auto p-4 sm:p-6">
      <Encabezado titulo="Mis actividades" descripcion="Llamadas, reuniones y visitas que tienes pendientes." />
      <div className="flex flex-wrap gap-1 mb-4">
        {FILTROS.map((x) => (
          <Link key={x.valor} href={x.valor === 'todas' ? '/crm/actividades' : `/crm/actividades?f=${x.valor}`}
            className={`px-3 py-1.5 rounded-md text-sm ${filtro === x.valor ? 'bg-marca text-white' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'}`}>
            {x.label}
          </Link>
        ))}
      </div>
      <ul className="bg-white rounded-lg shadow-sm divide-y divide-slate-100">
        {actividades.map((a) => {
          const estado = estadoVencimiento(a.vence)
          return (
            <li key={a.id} className="flex items-start gap-3 px-4 py-3 text-sm">
              <span className={`mt-0.5 ${CLASES_VENCIMIENTO[estado]}`}><IconoActividad icono={a.tipoIcono} size={18} /></span>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className={`font-medium ${CLASES_VENCIMIENTO[estado]}`}>{textoVencimiento(a.vence)}</span>
                  <span className="text-slate-800">{a.resumen || a.tipoNombre}</span>
                </div>
                <Link href={a.href} className="text-marca hover:underline">{a.titulo}</Link>
                <span className="text-xs text-slate-400"> · {a.modelo === 'oportunidad' ? 'Oportunidad' : 'Contacto'}</span>
                {a.nota && <p className="text-slate-600 mt-1 whitespace-pre-line">{a.nota}</p>}
              </div>
            </li>
          )
        })}
        {actividades.length === 0 && <li className="px-4 py-8 text-center text-slate-500">No tienes actividades en esta vista.</li>}
      </ul>
    </main>
  )
}
