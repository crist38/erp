import './talleres.css'
import { AppProvider } from './_components/Contexto'
import Toast from './_components/Toast'
import { modoFabricacion } from '@/lib/ventas/modo'

// Talleres: interfaz de operario para las órdenes de trabajo de Fabricación en Odoo
// (antes la app crist38/talleres). No usa el login del ERP: cada operario entra con
// su usuario de Odoo para que su trabajo quede registrado a su nombre.
// Con MODO_FABRICACION=propio las órdenes son las del ERP y el operario entra con su usuario del ERP.

// Lee MODO_FABRICACION al atender cada visita, no al compilar
export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Talleres Prowindows',
  description: 'Interfaz de operario para las órdenes de trabajo de Fabricación',
}

export const viewport = {
  themeColor: '#0f172a',
}

export default function TalleresLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="talleres">
      <AppProvider sistema={modoFabricacion() === 'propio' ? 'el ERP' : 'Odoo'}>
        {children}
        <Toast />
      </AppProvider>
    </div>
  )
}
