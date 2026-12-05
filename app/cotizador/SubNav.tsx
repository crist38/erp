'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Layers, Square, Triangle, Hammer, LifeBuoy, FileText, BarChart2, Settings, Scissors } from 'lucide-react'
import { puedeAcceder, type Rol } from '@/lib/roles'

// Secciones del cotizador (antes la app crist38/Termopanel)
const ITEMS = [
  { href: '/cotizador', label: 'Termopaneles', icon: Layers },
  { href: '/cotizador/monolitico', label: 'Vidrio monolítico', icon: Square },
  { href: '/cotizador/formas', label: 'Formas', icon: Triangle },
  { href: '/cotizador/corte', label: 'Planchas a cortar', icon: Scissors },
  { href: '/cotizador/obras', label: 'Fabricación de obras', icon: Hammer },
  { href: '/cotizador/reposiciones', label: 'Reposiciones', icon: LifeBuoy },
  { href: '/cotizador/cotizaciones', label: 'Cotizaciones', icon: FileText },
  { href: '/cotizador/reportes', label: 'Reportes', icon: BarChart2 },
  { href: '/cotizador/configuracion', label: 'Configuración', icon: Settings },
]

export function SubNav({ rol }: { rol: Rol }) {
  const pathname = usePathname()
  const items = ITEMS.filter((i) => puedeAcceder(rol, i.href))
  return (
    <div className="bg-white border-b border-slate-200">
      <div className="max-w-screen-2xl mx-auto px-4 flex gap-1 overflow-x-auto py-1.5">
        {items.map(({ href, label, icon: Icon }) => {
          const activo = pathname === href
          return (
            <Link key={href} href={href}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                activo ? 'bg-marca text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}>
              <Icon size={14} /> {label}
            </Link>
          )
        })}
      </div>
    </div>
  )
}
