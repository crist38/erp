import './talleres.css'
import { AppProvider } from './_components/Contexto'
import Toast from './_components/Toast'

// Talleres: interfaz de operario para las órdenes de trabajo de Fabricación en Odoo
// (antes la app crist38/talleres). No usa el login del ERP: cada operario entra con
// su usuario de Odoo para que su trabajo quede registrado a su nombre.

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
      <AppProvider>
        {children}
        <Toast />
      </AppProvider>
    </div>
  )
}
