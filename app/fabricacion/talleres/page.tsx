import { listarTalleresAdmin } from '@/app/actions/fabricacion'
import { Encabezado } from '@/app/components/ui'
import Pestanas from '../_Pestanas'
import { OperarioTalleres, TallerActivo } from './Formularios'

export const dynamic = 'force-dynamic'

export default async function TalleresAdminPage() {
  const { talleres, operarios } = await listarTalleresAdmin()
  return (
    <main className="max-w-screen-xl mx-auto p-4 sm:p-6">
      <Encabezado titulo="Fabricación" descripcion="Talleres del ERP y qué talleres ve cada operario en Talleres." />
      <Pestanas activa="talleres" admin />
      <section className="bg-white rounded-lg shadow-sm p-4 mb-4">
        <h2 className="font-medium text-slate-700 mb-2">Talleres</h2>
        <ul className="divide-y divide-slate-100 text-sm">
          {talleres.map((t) => (
            <li key={t.id} className="py-2 flex items-center justify-between gap-3">
              <span>{t.nombre} <span className="text-xs text-slate-400">{t.codigo} · {t.linea === 'pvc' ? 'PVC' : t.linea === 'aluminio' ? 'Aluminio' : 'Vidrio'}</span></span>
              <TallerActivo id={t.id} activo={t.activo} />
            </li>
          ))}
        </ul>
      </section>
      <section className="bg-white rounded-lg shadow-sm p-4">
        <h2 className="font-medium text-slate-700">Operarios</h2>
        <p className="text-xs text-slate-500 mb-3">Usuarios con rol Taller. Sin talleres marcados, el operario ve todos.</p>
        <ul className="divide-y divide-slate-100">
          {operarios.map((o) => (
            <li key={o.id} className="py-3">
              <OperarioTalleres usuarioId={o.id} nombre={o.nombre} talleres={talleres.map((t) => ({ id: t.id, nombre: t.nombre }))} marcados={o.talleres} />
            </li>
          ))}
          {!operarios.length && <li className="py-4 text-sm text-slate-400">No hay usuarios con rol Taller. Créelos en Administración → Usuarios.</li>}
        </ul>
      </section>
    </main>
  )
}
